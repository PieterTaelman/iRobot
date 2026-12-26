// Native tests for the copy of the screen that goes to the web app.
// Run with: pio test -e native
#include <unity.h>

#include <string>

#include "ScreenMirror.h"

void setUp() {}
void tearDown() {}

using Kind = ScreenMirror::Kind;

static ScreenMirror::Shape shape(Kind kind, int w, int h, const char* text = "", int radius = 0) {
    ScreenMirror::Shape s;
    s.kind = kind;
    s.x = 8;
    s.y = 50;
    s.w = w;
    s.h = h;
    s.radius = radius;
    s.color = 0xD01818;
    s.text = text;
    return s;
}

void test_json_has_the_shapes_in_order() {
    ScreenMirror m;
    m.clear(0x102030);
    m.set(1, shape(Kind::Fill, 100, 60, "", 8));
    m.set(2, shape(Kind::TextCenter, 90, 2, "a \"b\""));
    TEST_ASSERT_EQUAL_STRING(
        "{\"t\":\"screen\",\"w\":320,\"h\":240,\"bg\":\"#102030\",\"items\":["
        "{\"k\":\"fill\",\"x\":8,\"y\":50,\"w\":100,\"h\":60,\"c\":\"#d01818\",\"r\":8},"
        "{\"k\":\"center\",\"x\":8,\"y\":50,\"w\":90,\"font\":2,\"c\":\"#d01818\",\"text\":\"a \\\"b\\\"\"}]}",
        m.takeJson(1000).c_str());
}

void test_same_key_keeps_its_place_and_empty_shapes_are_left_out() {
    ScreenMirror m;
    m.clear(0);
    m.set(1, shape(Kind::Fill, 0, 10));
    m.set(2, shape(Kind::TextLeft, 10, 0, "label"));
    TEST_ASSERT_TRUE(m.takeJson(0).find("fill") == std::string::npos);
    m.set(1, shape(Kind::Fill, 50, 10));
    const std::string json = m.takeJson(0);
    TEST_ASSERT_TRUE(json.find("fill") < json.find("label"));
}

void test_sends_on_change_but_not_too_often() {
    ScreenMirror m;
    m.clear(0);
    TEST_ASSERT_TRUE(m.shouldSend(1000));
    m.takeJson(1000);
    TEST_ASSERT_FALSE(m.shouldSend(1600));
    m.set(1, shape(Kind::Fill, 5, 5));
    TEST_ASSERT_FALSE(m.shouldSend(1400));
    TEST_ASSERT_TRUE(m.shouldSend(1600));
    m.takeJson(1600);
    TEST_ASSERT_FALSE(m.set(1, shape(Kind::Fill, 5, 5)));  // nothing new
    TEST_ASSERT_FALSE(m.shouldSend(3000));
    TEST_ASSERT_TRUE(m.shouldSend(6600));  // refresh for new viewers
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_json_has_the_shapes_in_order);
    RUN_TEST(test_same_key_keeps_its_place_and_empty_shapes_are_left_out);
    RUN_TEST(test_sends_on_change_but_not_too_often);
    return UNITY_END();
}
