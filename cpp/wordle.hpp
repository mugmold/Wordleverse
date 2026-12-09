#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

namespace wordle {

inline constexpr std::size_t word_length = 5;

enum class Tile : std::uint8_t { gray, yellow, green };
using Pattern = std::array<Tile, word_length>;
using Dictionary = std::span<const std::string_view>;

// word views borrow five lowercase ASCII letters from the caller
struct Answer { std::string_view letters; };
struct Guess { std::string_view letters; };

struct Attempt {
    Guess guess;
    Pattern feedback;
};

Pattern score(Answer answer, Guess guess);

std::vector<std::optional<Guess>> guesses_for_patterns(
    Answer answer, Dictionary dictionary, std::span<const Pattern> patterns
);

std::vector<Answer> answers_for_attempts(Dictionary dictionary, std::span<const Attempt> attempts);

} // namespace wordle
