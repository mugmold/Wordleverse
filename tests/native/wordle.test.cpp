#include "wordle.hpp"

#include <algorithm>
#include <array>
#include <cassert>
#include <iostream>
#include <string>
#include <string_view>

namespace {

using wordle::Answer;
using wordle::Attempt;
using wordle::AttemptError;
using wordle::Guess;
using wordle::NextGuessMode;
using wordle::Pattern;
using wordle::PlayedTurn;
using wordle::RoundOutcome;
using wordle::TurnError;
using enum wordle::Tile;

constexpr Pattern all_gray{gray, gray, gray, gray, gray};
constexpr Pattern all_green{green, green, green, green, green};

void test_scoring() {
    assert(wordle::score(Answer{"apple"}, Guess{"apple"}) == all_green);
    assert(wordle::score(Answer{"crane"}, Guess{"mould"}) == all_gray);
    assert((wordle::score(Answer{"crane"}, Guess{"naerc"}) == Pattern{yellow, yellow, yellow, yellow, yellow}));
    assert((wordle::score(Answer{"apple"}, Guess{"allee"}) == Pattern{green, yellow, gray, gray, green}));
    assert((wordle::score(Answer{"abbey"}, Guess{"bobby"}) == Pattern{yellow, gray, green, gray, green}));
}

void test_play_turns() {
    using namespace std::string_view_literals;
    constexpr std::array dictionary{"apple"sv, "allee"sv, "crane"sv};
    constexpr Answer answer{"apple"};
    constexpr Guess wrong{"allee"};
    constexpr Guess winning{"apple"};
    assert(wordle::round_outcome(answer, std::nullopt, 0) == RoundOutcome::playing);
    assert(wordle::round_outcome(answer, winning, 1) == RoundOutcome::won);
    assert(wordle::round_outcome(answer, wrong, 6) == RoundOutcome::lost);
    assert(std::get<TurnError>(wordle::play_turn(dictionary, answer, std::nullopt, 0, Guess{"qzxqx"}))
        == TurnError::unknown_word);
    assert(std::get<TurnError>(wordle::play_turn(dictionary, answer, winning, 1, wrong)) == TurnError::finished);
    assert(std::get<TurnError>(wordle::play_turn(dictionary, answer, wrong, 6, winning)) == TurnError::finished);

    const auto first = std::get<PlayedTurn>(wordle::play_turn(dictionary, answer, std::nullopt, 0, wrong));
    assert((first.feedback == Pattern{green, yellow, gray, gray, green}));
    assert(first.outcome == RoundOutcome::playing);
    const auto sixth_win = std::get<PlayedTurn>(wordle::play_turn(dictionary, answer, wrong, 5, winning));
    assert(sixth_win.feedback == all_green && sixth_win.outcome == RoundOutcome::won);
    const auto sixth_loss = std::get<PlayedTurn>(wordle::play_turn(dictionary, answer, wrong, 5, wrong));
    assert(sixth_loss.outcome == RoundOutcome::lost);
}

void test_answer_draws() {
    using namespace std::string_view_literals;
    constexpr std::array words{"apple"sv, "crane"sv, "plume"sv};
    const auto first = wordle::draw_answer(words, {}, std::nullopt, 11).value();
    const auto same_seed = wordle::draw_answer(words, {}, std::nullopt, 11).value();
    assert(first.answer.letters == same_seed.answer.letters && first.remaining == same_seed.remaining);
    const auto second = wordle::draw_answer(words, first.remaining, first.answer, 12).value();
    const auto third = wordle::draw_answer(words, second.remaining, second.answer, 13).value();
    assert(second.answer.letters == first.remaining.back());
    assert(third.answer.letters == first.remaining.front());
    assert(third.remaining.empty());
    const auto next = wordle::draw_answer(words, {}, first.answer, 11).value();
    assert(next.answer.letters != first.answer.letters && next.remaining.size() == words.size() - 1);

    constexpr std::array stale{"bogus"sv, "plume"sv, "plume"sv};
    const auto last_valid = wordle::draw_answer(words, stale, first.answer, 14).value();
    assert(last_valid.answer.letters == "plume" && last_valid.remaining.empty());
    constexpr std::array only_one{"apple"sv};
    assert(wordle::draw_answer(only_one, {}, Answer{"apple"}, 0)->answer.letters == "apple");
    assert(!wordle::draw_answer({}, {}, std::nullopt, 0));
}

void test_large_dictionary_draw() {
    std::vector<std::string> labels(8635, "aaaaa");
    std::vector<std::string_view> dictionary;
    for (std::size_t index = 0; index < labels.size(); ++index) {
        auto value = index;
        for (auto& letter : labels[index]) {
            letter = static_cast<char>('a' + value % 26);
            value /= 26;
        }
        dictionary.push_back(labels[index]);
    }

    auto draw = wordle::draw_answer(dictionary, {}, std::nullopt, 11).value();
    const auto alternate = wordle::draw_answer(dictionary, {}, std::nullopt, 12).value();
    assert(draw.remaining.size() + 1 == dictionary.size());
    assert(draw.remaining != alternate.remaining);
    draw.remaining.push_back(draw.answer.letters);
    std::ranges::sort(draw.remaining);
    std::ranges::sort(dictionary);
    assert(draw.remaining == dictionary);
}

void test_guesses_for_patterns() {
    constexpr std::array words{std::string_view{"mould"}, std::string_view{"shift"}, std::string_view{"mould"}};
    constexpr Pattern impossible{green, green, green, green, yellow};
    constexpr std::array patterns{all_gray, all_gray, impossible, all_gray, all_gray, all_green};
    const auto matches = wordle::guesses_for_patterns(Answer{"crane"}, words, patterns);

    assert(matches.size() == patterns.size());
    assert(matches[0] && matches[0]->letters == "mould");
    assert(matches[1] && matches[1]->letters == "shift");
    assert(!matches[2]);
    assert(matches[3] && matches[3]->letters == "mould");
    assert(matches[4] && matches[4]->letters == "shift");
    assert(matches[5] && matches[5]->letters == "crane");
    assert(wordle::guesses_for_patterns(Answer{"crane"}, words, {}).empty());

    constexpr std::array early_finish{all_gray, impossible, all_green, all_gray, all_green, impossible};
    const auto early_matches = wordle::guesses_for_patterns(Answer{"crane"}, words, early_finish);
    assert(early_matches.size() == 3);
    assert(early_matches[0] && early_matches[0]->letters == "mould");
    assert(!early_matches[1]);
    assert(early_matches[2] && early_matches[2]->letters == "crane");
}

void test_answers_for_attempts() {
    using namespace std::string_view_literals;
    constexpr std::array words{"apple"sv, "ample"sv, "amble"sv, "apply"sv, "crane"sv};
    constexpr std::array attempts{
        Attempt{Guess{"allee"}, Pattern{green, yellow, gray, gray, green}},
        Attempt{Guess{"puppy"}, Pattern{yellow, gray, green, gray, gray}},
    };
    constexpr std::array conflicting{
        Attempt{Guess{"apple"}, all_green},
        Attempt{Guess{"crane"}, all_green},
    };

    const auto matches = wordle::answers_for_attempts(words, attempts);
    assert(matches.answers.size() == 1 && matches.answers.front().letters == "apple");
    assert(!matches.first_unmatched_row);
    const auto conflict = wordle::answers_for_attempts(words, conflicting);
    assert(conflict.answers.empty() && conflict.first_unmatched_row == 1);
    const auto empty = wordle::answers_for_attempts(words, {});
    assert(empty.answers.empty() && !empty.first_unmatched_row);
    const auto without_dictionary = wordle::answers_for_attempts({}, attempts);
    assert(without_dictionary.answers.empty() && without_dictionary.first_unmatched_row == 0);
}

void test_solver_rules() {
    using namespace std::string_view_literals;
    constexpr std::array words{"apple"sv, "crane"sv, "slate"sv, "mould"sv, "scout"sv};
    constexpr Attempt gray_guess{Guess{"crane"}, all_gray};
    constexpr Attempt solved{Guess{"crane"}, all_green};
    constexpr Attempt incomplete{Guess{std::string_view{"sl\0te", 5}}, all_gray};
    constexpr Attempt made_up{Guess{"qzxqx"}, all_gray};
    assert(wordle::contains_word(words, "crane"));
    assert(!wordle::contains_word(words, "qzxqx"));

    const auto gap = std::get<wordle::AttemptIssue>(wordle::analyze_attempts(words, std::array{gray_guess, incomplete}));
    assert(gap.reason == AttemptError::incomplete && gap.row == 1 && gap.column == 2);
    const auto unknown = std::get<wordle::AttemptIssue>(wordle::analyze_attempts(words, std::array{made_up}));
    assert(unknown.reason == AttemptError::unknown_word && unknown.row == 0);
    const auto extra = std::get<wordle::AttemptIssue>(wordle::analyze_attempts(words, std::array{solved, incomplete}));
    assert(extra.reason == AttemptError::after_solve && extra.row == 1);

    const auto matches = std::get<wordle::AnswerAnalysis>(wordle::analyze_attempts(words, std::array{gray_guess}));
    assert(matches.next_guess == NextGuessMode::explore && matches.matches.answers.size() == 1
        && matches.matches.answers[0].letters == "mould");
    const auto ended = std::get<wordle::AnswerAnalysis>(wordle::analyze_attempts(words, std::array{solved}));
    assert(ended.next_guess == NextGuessMode::none && ended.matches.answers.size() == 1
        && ended.matches.answers[0].letters == "crane");
    constexpr Attempt yellow_guess{Guess{"crane"}, Pattern{yellow, gray, gray, gray, gray}};
    const auto contradictory = std::get<wordle::AnswerAnalysis>(
        wordle::analyze_attempts(words, std::array{gray_guess, gray_guess, yellow_guess})
    );
    assert(contradictory.matches.answers.empty() && contradictory.matches.first_unmatched_row == 2);
    const std::vector five_guesses(5, gray_guess);
    const std::vector six_guesses(6, gray_guess);
    const std::vector seven_guesses(7, gray_guess);
    assert(std::get<wordle::AnswerAnalysis>(wordle::analyze_attempts(words, five_guesses)).next_guess == NextGuessMode::final);
    assert(std::get<wordle::AnswerAnalysis>(wordle::analyze_attempts(words, six_guesses)).next_guess == NextGuessMode::none);
    assert(std::get<wordle::AttemptIssue>(wordle::analyze_attempts(words, seven_guesses)).reason == AttemptError::too_many);
}

void test_suggested_guess() {
    using namespace std::string_view_literals;
    constexpr std::array words{"fight"sv, "light"sv, "might"sv, "night"sv, "flint"sv};
    constexpr std::array answers{Answer{"fight"}, Answer{"light"}, Answer{"might"}, Answer{"night"}};
    const auto probe = wordle::suggest_guess(words, answers);
    assert(probe && probe->guess.letters == "flint" && probe->expected_answers == 1.0 && !probe->possible_answer);
    const auto final_guess = wordle::suggest_guess(words, answers, NextGuessMode::final);
    assert(final_guess && final_guess->guess.letters == "fight" && final_guess->possible_answer);

    constexpr std::array tie_words{"flint"sv, "light"sv, "fight"sv};
    constexpr std::array tie_answers{Answer{"fight"}, Answer{"light"}};
    const auto tied = wordle::suggest_guess(tie_words, tie_answers);
    assert(tied && tied->guess.letters == "light");
    assert(!wordle::suggest_guess(words, {}));
    assert(!wordle::suggest_guess({}, answers));
}

} // namespace

int main() {
    test_scoring();
    test_play_turns();
    test_answer_draws();
    test_large_dictionary_draw();
    test_guesses_for_patterns();
    test_answers_for_attempts();
    test_solver_rules();
    test_suggested_guess();
    std::cout << "C++ gameplay, Wordoodle, and solver tests passed\n";
}
