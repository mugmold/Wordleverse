#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>
#include <variant>
#include <vector>

namespace wordle {

inline constexpr std::size_t word_length = 5;
inline constexpr std::size_t round_limit = 6;

enum class Tile : std::uint8_t { gray, yellow, green };
using Pattern = std::array<Tile, word_length>;
using Dictionary = std::span<const std::string_view>;
inline constexpr Pattern solved_pattern = [] {
    Pattern pattern{};
    pattern.fill(Tile::green);
    return pattern;
}();

// word views borrow five lowercase ASCII letters from the caller
struct Answer { std::string_view letters; };
struct Guess { std::string_view letters; };

struct Attempt {
    Guess guess;
    Pattern feedback;
};

struct GuessSuggestion {
    Guess guess;
    double expected_answers;
    bool possible_answer;
};

enum class RoundOutcome : std::uint8_t { playing, won, lost };
enum class TurnError : std::uint8_t { unknown_word, finished };

struct PlayedTurn {
    Pattern feedback;
    RoundOutcome outcome;
};

struct AnswerDraw {
    Answer answer;
    std::vector<std::string_view> remaining;
};

enum class AttemptError : std::uint8_t { incomplete = 1, unknown_word, after_solve, too_many };
enum class NextGuessMode : std::uint8_t { none, explore, final };

struct AttemptIssue {
    AttemptError reason;
    std::size_t row;
    std::size_t column = 0;
};

struct AnswerMatches {
    std::vector<Answer> answers;
    std::optional<std::size_t> first_unmatched_row;
};

struct AnswerAnalysis {
    AnswerMatches matches;
    NextGuessMode next_guess;
};

bool contains_word(Dictionary dictionary, std::string_view letters);
std::vector<std::string_view> shuffle_words(Dictionary words, std::uint32_t seed);
std::optional<AnswerDraw> draw_answer(
    Dictionary dictionary, Dictionary remaining, std::optional<Answer> previous, std::uint32_t seed
);
RoundOutcome round_outcome(Answer answer, std::optional<Guess> last_guess, std::size_t guesses_played);
std::variant<PlayedTurn, TurnError> play_turn(
    Dictionary dictionary, Answer answer, std::optional<Guess> last_guess, std::size_t guesses_played, Guess guess
);

Pattern score(Answer answer, Guess guess);

std::vector<std::optional<Guess>> guesses_for_patterns(
    Answer answer, Dictionary dictionary, std::span<const Pattern> patterns
);

AnswerMatches answers_for_attempts(Dictionary dictionary, std::span<const Attempt> attempts);

std::variant<AnswerAnalysis, AttemptIssue> analyze_attempts(Dictionary dictionary, std::span<const Attempt> attempts);

std::optional<GuessSuggestion> suggest_guess(
    Dictionary dictionary, std::span<const Answer> answers, NextGuessMode mode = NextGuessMode::explore
);

} // namespace wordle
