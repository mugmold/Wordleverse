#include "wordle.hpp"

#include <algorithm>

namespace {

using wordle::Attempt;
using wordle::Answer;
using wordle::Guess;
using wordle::Pattern;
using wordle::Tile;
using wordle::word_length;

std::vector<std::string_view> unpack_words(std::string_view packed) {
    std::vector<std::string_view> words;
    words.reserve(packed.size() / word_length);
    for (std::size_t offset = 0; offset < packed.size(); offset += word_length) {
        words.push_back(packed.substr(offset, word_length));
    }
    return words;
}

Pattern unpack_feedback(std::span<const std::uint8_t> bytes, std::size_t offset) {
    Pattern pattern{};
    const auto row = bytes.subspan(offset, word_length);
    std::ranges::transform(row, pattern.begin(), [](std::uint8_t value) {
        return static_cast<Tile>(value);
    });
    return pattern;
}

void pack_feedback(const Pattern& feedback, std::uint8_t* output) {
    const auto results = std::span<std::uint8_t, word_length>{output, word_length};
    std::ranges::transform(feedback, results.begin(), [](Tile tile) {
        return static_cast<std::uint8_t>(tile);
    });
}

std::optional<Guess> unpack_last_guess(const char* letters) {
    if (!letters) return std::nullopt;
    return Guess{std::string_view{letters, word_length}};
}

} // namespace

// WebAssembly passes addresses of packed five-byte words and color rows
extern "C" bool wordle_has_word(const char* dictionary, std::size_t word_count, const char* word) {
    const auto words = unpack_words({dictionary, word_count * word_length});
    return wordle::contains_word(words, std::string_view{word, word_length});
}

extern "C" std::uint8_t wordle_round_outcome(const char* answer, const char* last_guess, std::size_t guesses_played) {
    return static_cast<std::uint8_t>(wordle::round_outcome(
        Answer{std::string_view{answer, word_length}}, unpack_last_guess(last_guess), guesses_played
    ));
}

extern "C" std::int32_t play_wordle_guess(
    const char* dictionary,
    std::size_t word_count,
    const char* answer,
    const char* last_guess,
    std::size_t guesses_played,
    const char* guess,
    std::uint8_t* output
) {
    const auto words = unpack_words({dictionary, word_count * word_length});
    const auto turn = wordle::play_turn(
        words, Answer{std::string_view{answer, word_length}},
        unpack_last_guess(last_guess), guesses_played, Guess{std::string_view{guess, word_length}}
    );
    if (const auto* error = std::get_if<wordle::TurnError>(&turn)) {
        return *error == wordle::TurnError::unknown_word ? -1 : -2;
    }
    const auto& played = std::get<wordle::PlayedTurn>(turn);
    pack_feedback(played.feedback, output);
    return static_cast<std::int32_t>(played.outcome);
}

extern "C" std::size_t draw_wordle_answer(
    const char* dictionary,
    std::size_t word_count,
    const char* remaining,
    std::size_t remaining_count,
    const char* previous,
    char* output,
    std::uint32_t seed
) {
    const auto words = unpack_words({dictionary, word_count * word_length});
    const auto unused = unpack_words({remaining, remaining_count * word_length});
    std::optional<Answer> last_answer;
    if (previous) last_answer = Answer{std::string_view{previous, word_length}};
    const auto draw = wordle::draw_answer(words, unused, last_answer, seed);
    if (!draw) return 0;

    auto results = std::span{output, word_count * word_length};
    std::ranges::copy(draw->answer.letters, results.begin());
    results = results.subspan(word_length);
    for (const auto word : draw->remaining) {
        std::ranges::copy(word, results.begin());
        results = results.subspan(word_length);
    }
    return draw->remaining.size() + 1;
}

extern "C" std::int32_t solve_wordoodle(
    const char* answer,
    const char* dictionary,
    std::size_t word_count,
    const std::uint8_t* rows,
    std::size_t row_count,
    char* output,
    std::uint32_t seed
) {
    const auto words = unpack_words({dictionary, word_count * word_length});
    const Answer answer_word{std::string_view{answer, word_length}};
    if (!wordle::contains_word(words, answer_word.letters)) return -1;
    const auto shuffled = wordle::shuffle_words(words, seed);
    const auto feedback = std::span{rows, row_count * word_length};
    std::vector<Pattern> patterns;
    patterns.reserve(row_count);
    for (std::size_t offset = 0; offset < feedback.size(); offset += word_length) {
        patterns.push_back(unpack_feedback(feedback, offset));
    }

    const auto guesses = wordle::guesses_for_patterns(answer_word, shuffled, patterns);
    auto results = std::span{output, row_count * word_length};
    for (std::size_t index = 0; index < guesses.size(); ++index) {
        auto slot = results.subspan(index * word_length, word_length);
        if (guesses[index]) {
            std::ranges::copy(guesses[index]->letters, slot.begin());
        } else {
            std::ranges::fill(slot, '\0');
        }
    }
    return static_cast<std::int32_t>(guesses.size());
}

// the caller leaves room for every dictionary word in case they all match
extern "C" std::size_t solve_wordle(
    const char* dictionary,
    std::size_t word_count,
    const char* guesses,
    const std::uint8_t* rows,
    std::size_t row_count,
    char* output,
    std::uint8_t* metadata
) {
    const auto words = unpack_words({dictionary, word_count * word_length});
    const auto played = std::string_view{guesses, row_count * word_length};
    const auto feedback = std::span{rows, row_count * word_length};
    std::vector<Attempt> attempts;
    attempts.reserve(row_count);
    for (std::size_t offset = 0; offset < feedback.size(); offset += word_length) {
        const Guess guess{played.substr(offset, word_length)};
        const auto pattern = unpack_feedback(feedback, offset);
        attempts.push_back({guess, pattern});
    }

    // zero in the last byte means every row has a match
    const auto details = std::span<std::uint8_t, 5>{metadata, 5};
    std::ranges::fill(details, 0);
    const auto analysis = wordle::analyze_attempts(words, attempts);
    if (const auto* issue = std::get_if<wordle::AttemptIssue>(&analysis)) {
        details[0] = static_cast<std::uint8_t>(issue->reason);
        details[1] = static_cast<std::uint8_t>(issue->row);
        details[2] = static_cast<std::uint8_t>(issue->column);
        return 0;
    }
    const auto& result = std::get<wordle::AnswerAnalysis>(analysis);
    details[3] = static_cast<std::uint8_t>(result.next_guess);
    if (const auto row = result.matches.first_unmatched_row) details[4] = static_cast<std::uint8_t>(*row + 1);
    auto results = std::span{output, word_count * word_length};
    for (const auto& match : result.matches.answers) {
        std::ranges::copy(match.letters, results.begin());
        results = results.subspan(word_length);
    }
    return result.matches.answers.size();
}

extern "C" bool suggest_wordle_guess(
    const char* dictionary,
    std::size_t word_count,
    const char* candidates,
    std::size_t answer_count,
    std::uint8_t mode,
    char* output
) {
    const auto words = unpack_words({dictionary, word_count * word_length});
    const std::string_view packed_answers{candidates, answer_count * word_length};
    std::vector<wordle::Answer> answers;
    answers.reserve(answer_count);
    for (std::size_t offset = 0; offset < packed_answers.size(); offset += word_length) {
        answers.push_back({packed_answers.substr(offset, word_length)});
    }

    const auto suggestion = wordle::suggest_guess(words, answers, static_cast<wordle::NextGuessMode>(mode));
    if (!suggestion) return false;
    std::ranges::copy(suggestion->guess.letters, std::span{output, word_length}.begin());
    return true;
}
