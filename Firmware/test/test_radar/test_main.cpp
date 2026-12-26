// Native tests for the radar page.
// Run with: pio test -e native
#include <unity.h>

#include "Radar.h"

void setUp() {}
void tearDown() {}

void test_ring_limits_match_the_app() {
    TEST_ASSERT_EQUAL(0, radar::ringOf(-60));
    TEST_ASSERT_EQUAL(1, radar::ringOf(-61));
    TEST_ASSERT_EQUAL(1, radar::ringOf(-72));
    TEST_ASSERT_EQUAL(2, radar::ringOf(-84));
    TEST_ASSERT_EQUAL(3, radar::ringOf(-85));
}

void test_a_dot_lies_in_its_ring() {
    // Also with the large numbers that are made from a Bluetooth address.
    for (uint32_t id : {1u, 2u, 77u, 0x7FFFFFFFu, 0xFFFFFFFFu}) {
        for (int ring = 0; ring < radar::kRings; ++ring) {
            const radar::Spot s = radar::spotOf(id, ring);
            TEST_ASSERT_EQUAL(ring, radar::pixelAt(s.x, s.y).ring);
        }
    }
}

void test_pixels_know_their_direction_and_ring() {
    TEST_ASSERT_EQUAL(0, radar::pixelAt(radar::kMiddle, 10).angle);
    TEST_ASSERT_EQUAL(64, radar::pixelAt(radar::kSize - 10, radar::kMiddle).angle);
    TEST_ASSERT_EQUAL(192, radar::pixelAt(10, radar::kMiddle).angle);
    TEST_ASSERT_EQUAL(0, radar::pixelAt(radar::kMiddle, radar::kMiddle).ring);
    TEST_ASSERT_EQUAL(radar::kOutside, radar::pixelAt(0, 0).ring);
}

void test_beam_fades_behind_its_front() {
    TEST_ASSERT_EQUAL(15, radar::beam(10, 10));
    TEST_ASSERT_EQUAL(0, radar::beam(10, 11));
    TEST_ASSERT_GREATER_THAN(radar::beam(10, 230), radar::beam(10, 0));
    TEST_ASSERT_EQUAL(0, radar::beam(10, 200));
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_ring_limits_match_the_app);
    RUN_TEST(test_a_dot_lies_in_its_ring);
    RUN_TEST(test_pixels_know_their_direction_and_ring);
    RUN_TEST(test_beam_fades_behind_its_front);
    return UNITY_END();
}
