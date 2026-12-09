#include "wordle.hpp"

#include <algorithm>
#include <random>

namespace {

using wordle::Attempt;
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

} // namespace

// WebAssembly passes addresses of packed five-byte words and color rows
extern "C" void score_wordle(const char* answer, const char* guess, std::uint8_t* output) {
    const wordle::Answer answer_word{std::string_view{answer, word_length}};
    const Guess guess_word{std::string_view{guess, word_length}};
    const auto feedback = wordle::score(answer_word, guess_word);
    auto results = std::span<std::uint8_t, word_length>{output, word_length};
    std::ranges::transform(feedback, results.begin(), [](Tile tile) {
        return static_cast<std::uint8_t>(tile);
    });
}

extern "C" void solve_wordoodle(
    const char* answer,
    const char* dictionary,
    std::size_t word_count,
    const std::uint8_t* rows,
    std::size_t row_count,
    char* output,
    std::uint32_t seed
) {
    auto words = unpack_words({dictionary, word_count * word_length});
    std::mt19937 random{seed};
    std::shuffle(words.begin(), words.end(), random);
    const auto feedback = std::span{rows, row_count * word_length};
    std::vector<Pattern> patterns;
    patterns.reserve(row_count);
    for (std::size_t offset = 0; offset < feedback.size(); offset += word_length) {
        patterns.push_back(unpack_feedback(feedback, offset));
    }

    const wordle::Answer answer_word{std::string_view{answer, word_length}};
    const auto guesses = wordle::guesses_for_patterns(answer_word, words, patterns);
    auto results = std::span{output, row_count * word_length};
    for (std::size_t index = 0; index < guesses.size(); ++index) {
        auto slot = results.subspan(index * word_length, word_length);
        if (guesses[index]) {
            std::ranges::copy(guesses[index]->letters, slot.begin());
        } else {
            std::ranges::fill(slot, '\0');
        }
    }
}

// the caller leaves room for every dictionary word in case they all match
extern "C" std::size_t solve_wordle(
    const char* dictionary,
    std::size_t word_count,
    const char* guesses,
    const std::uint8_t* rows,
    std::size_t row_count,
    char* output
) {
    if (row_count == 0) return 0;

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

    const auto matches = wordle::answers_for_attempts(words, attempts);
    auto results = std::span{output, word_count * word_length};
    for (const auto& match : matches) {
        std::ranges::copy(match.letters, results.begin());
        results = results.subspan(word_length);
    }
    return matches.size();
}
