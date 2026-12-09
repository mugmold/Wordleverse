#include "wordle.hpp"

#include <array>
#include <cassert>
#include <iostream>
#include <string_view>

namespace {

using wordle::Answer;
using wordle::Attempt;
using wordle::Guess;
using wordle::Pattern;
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

void test_guesses_for_patterns() {
    constexpr std::array words{std::string_view{"mould"}, std::string_view{"shift"}, std::string_view{"mould"}};
    constexpr Pattern impossible{green, green, green, green, yellow};
    constexpr std::array patterns{all_gray, all_green, all_gray, impossible, all_gray, all_gray};
    const auto matches = wordle::guesses_for_patterns(Answer{"crane"}, words, patterns);

    assert(matches.size() == patterns.size());
    assert(matches[0] && matches[0]->letters == "mould");
    assert(matches[1] && matches[1]->letters == "crane");
    assert(matches[2] && matches[2]->letters == "shift");
    assert(!matches[3]);
    assert(matches[4] && matches[4]->letters == "mould");
    assert(matches[5] && matches[5]->letters == "shift");
    assert(wordle::guesses_for_patterns(Answer{"crane"}, words, {}).empty());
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

    const auto answers = wordle::answers_for_attempts(words, attempts);
    assert(answers.size() == 1 && answers.front().letters == "apple");
    assert(wordle::answers_for_attempts(words, conflicting).empty());
    assert(wordle::answers_for_attempts(words, {}).empty());
    assert(wordle::answers_for_attempts({}, attempts).empty());
}

} // namespace

int main() {
    test_scoring();
    test_guesses_for_patterns();
    test_answers_for_attempts();
    std::cout << "C++ scoring and solvers passed\n";
}
