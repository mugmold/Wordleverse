#include "wordle.hpp"

#include <algorithm>
#include <random>
#include <unordered_set>
#include <utility>

namespace wordle {
namespace {

std::vector<std::string_view> shuffle_with(Dictionary words, std::mt19937& random) {
    std::vector<std::string_view> shuffled(words.begin(), words.end());
    std::shuffle(shuffled.begin(), shuffled.end(), random);
    return shuffled;
}

} // namespace

bool contains_word(Dictionary dictionary, std::string_view letters) {
    return std::ranges::find(dictionary, letters) != dictionary.end();
}

std::vector<std::string_view> shuffle_words(Dictionary words, std::uint32_t seed) {
    std::mt19937 random{seed};
    return shuffle_with(words, random);
}

std::optional<AnswerDraw> draw_answer(
    Dictionary dictionary, Dictionary remaining, std::optional<Answer> previous, std::uint32_t seed
) {
    if (dictionary.empty()) return std::nullopt;

    std::vector<std::string_view> deck;
    if (!remaining.empty()) {
        std::unordered_set<std::string_view> unused(dictionary.begin(), dictionary.end());
        deck.reserve(remaining.size());
        for (const auto word : remaining) {
            if (unused.erase(word)) deck.push_back(word);
        }
    }

    std::mt19937 random{seed};
    if (deck.empty()) deck = shuffle_with(dictionary, random);
    if (previous && deck.size() > 1 && deck.back() == previous->letters) {
        std::uniform_int_distribution<std::size_t> pick(0, deck.size() - 2);
        std::swap(deck.back(), deck[pick(random)]);
    }

    const Answer answer{deck.back()};
    deck.pop_back();
    return AnswerDraw{answer, std::move(deck)};
}

RoundOutcome round_outcome(Answer answer, std::optional<Guess> last_guess, std::size_t guesses_played) {
    if (last_guess && last_guess->letters == answer.letters) return RoundOutcome::won;
    return guesses_played >= round_limit ? RoundOutcome::lost : RoundOutcome::playing;
}

std::variant<PlayedTurn, TurnError> play_turn(
    Dictionary dictionary, Answer answer, std::optional<Guess> last_guess, std::size_t guesses_played, Guess guess
) {
    if (round_outcome(answer, last_guess, guesses_played) != RoundOutcome::playing) return TurnError::finished;
    if (!contains_word(dictionary, guess.letters)) return TurnError::unknown_word;
    return PlayedTurn{score(answer, guess), round_outcome(answer, guess, guesses_played + 1)};
}

std::variant<AnswerAnalysis, AttemptIssue> analyze_attempts(Dictionary dictionary, std::span<const Attempt> attempts) {
    for (std::size_t row = 0; row < attempts.size(); ++row) {
        if (row >= round_limit) return AttemptIssue{AttemptError::too_many, row};
        const auto& attempt = attempts[row];
        const auto gap = attempt.guess.letters.find('\0');
        const auto first_missing = std::min(gap, attempt.guess.letters.size());
        if (first_missing < word_length) return AttemptIssue{AttemptError::incomplete, row, first_missing};
        if (!contains_word(dictionary, attempt.guess.letters)) return AttemptIssue{AttemptError::unknown_word, row};
        if (attempt.feedback == solved_pattern && row + 1 < attempts.size()) {
            return AttemptIssue{AttemptError::after_solve, row + 1};
        }
    }

    auto mode = NextGuessMode::none;
    if (!attempts.empty() && attempts.size() < round_limit && attempts.back().feedback != solved_pattern) {
        mode = attempts.size() + 1 == round_limit ? NextGuessMode::final : NextGuessMode::explore;
    }
    return AnswerAnalysis{answers_for_attempts(dictionary, attempts), mode};
}

} // namespace wordle
