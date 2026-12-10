#include "wordle.hpp"

#include <algorithm>
#include <limits>

namespace wordle {
namespace {

constexpr std::size_t tile_state_count = 3;
constexpr std::size_t pattern_count = 243; // three states for each of five tiles

struct PatternGuesses {
    std::size_t requested_rows = 0;
    std::size_t next_index = 0;
    std::vector<Guess> words;

    void add(Guess guess) {
        if (words.size() < requested_rows && std::ranges::find(words, guess.letters, &Guess::letters) == words.end()) {
            words.push_back(guess);
        }
    }

    std::optional<Guess> next_guess() {
        if (words.empty()) return std::nullopt;

        const auto word = words[next_index];
        next_index = (next_index + 1) % words.size();
        return word;
    }
};

std::size_t letter_index(char letter) {
    return static_cast<std::size_t>(letter - 'a');
}

std::size_t pattern_index(const Pattern& pattern) {
    std::size_t index = 0;
    for (Tile tile : pattern) {
        index = index * tile_state_count + static_cast<std::size_t>(tile);
    }
    return index;
}

} // namespace

Pattern score(Answer answer, Guess guess) {
    Pattern feedback{};
    std::array<int, 26> remaining{};

    // count only the letters left after exact matches
    for (std::size_t position = 0; position < word_length; ++position) {
        if (guess.letters[position] == answer.letters[position]) {
            feedback[position] = Tile::green;
        } else {
            ++remaining[letter_index(answer.letters[position])];
        }
    }

    for (std::size_t position = 0; position < word_length; ++position) {
        if (feedback[position] == Tile::green) continue;

        auto& copies = remaining[letter_index(guess.letters[position])];
        if (copies > 0) {
            feedback[position] = Tile::yellow;
            --copies;
        }
    }
    return feedback;
}

std::vector<std::optional<Guess>> guesses_for_patterns(
    Answer answer, Dictionary dictionary, std::span<const Pattern> patterns
) {
    const auto solved = std::ranges::find(patterns, solved_pattern);
    if (solved != patterns.end()) {
        patterns = patterns.first(static_cast<std::size_t>(solved - patterns.begin()) + 1);
    }

    std::array<PatternGuesses, pattern_count> matches{};
    for (const auto& pattern : patterns) {
        ++matches[pattern_index(pattern)].requested_rows;
    }
    matches[pattern_index(solved_pattern)].add(Guess{answer.letters});

    for (const auto letters : dictionary) {
        const Guess guess{letters};
        matches[pattern_index(score(answer, guess))].add(guess);
    }

    std::vector<std::optional<Guess>> results;
    results.reserve(patterns.size());
    for (const auto& pattern : patterns) {
        results.push_back(matches[pattern_index(pattern)].next_guess());
    }
    return results;
}

AnswerMatches answers_for_attempts(Dictionary dictionary, std::span<const Attempt> attempts) {
    if (attempts.empty()) return {};

    AnswerMatches matches{};
    std::size_t longest_prefix = 0;
    for (const auto letters : dictionary) {
        const Answer candidate{letters};
        const auto mismatch = std::ranges::find_if(attempts, [candidate](const Attempt& attempt) {
            return score(candidate, attempt.guess) != attempt.feedback;
        });
        if (mismatch == attempts.end()) {
            matches.answers.push_back(candidate);
        } else {
            longest_prefix = std::max(longest_prefix, static_cast<std::size_t>(mismatch - attempts.begin()));
        }
    }
    if (matches.answers.empty()) matches.first_unmatched_row = longest_prefix;
    return matches;
}

std::optional<GuessSuggestion> suggest_guess(Dictionary dictionary, std::span<const Answer> answers, NextGuessMode mode) {
    if (answers.empty() || mode == NextGuessMode::none) return std::nullopt;
    const std::array final_guess{answers.front().letters};
    if (mode == NextGuessMode::final) dictionary = final_guess;

    std::optional<GuessSuggestion> best;
    auto best_cost = std::numeric_limits<std::uint64_t>::max();

    for (const auto letters : dictionary) {
        const Guess guess{letters};
        std::array<std::uint64_t, pattern_count> buckets{};
        std::uint64_t cost = 0;
        for (const auto answer : answers) {
            auto& count = buckets[pattern_index(score(answer, guess))];
            // add the change in the squared bucket size
            cost += 2 * count + 1;
            ++count;
            if (cost > best_cost) break;
        }

        if (cost > best_cost) continue;
        const bool is_answer = buckets.back() != 0;
        if (cost == best_cost && (!is_answer || (best && best->possible_answer))) continue;

        best = GuessSuggestion{guess, static_cast<double>(cost) / static_cast<double>(answers.size()), is_answer};
        best_cost = cost;
        if (is_answer && cost == answers.size()) break;
    }
    return best;
}

} // namespace wordle
