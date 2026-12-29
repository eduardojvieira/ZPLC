/*
 * The pin probe of the HIL image (CONFIG_ZPLC_HIL_PINS) on gpio_emul: the level it reports is the level of the pin and
 * not the bit of the image, and the resistor of an input can be switched and comes back.
 * SPDX-License-Identifier: MIT
 *
 * gpio_emul gives a pin the level of its resistor, as an unconnected pin of a chip has. What it cannot show is that a
 * real pad reads its own level: only a board does.
 */
#include <errno.h>
#include <string.h>

#include <zephyr/device.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/gpio/gpio_emul.h>
#include <zephyr/ztest.h>

#include <zplc_core.h>
#include <zplc_hal.h>
#include <zplc_isa.h>

/* The default alias profile: DO0 to DO3 are channels 0 to 3 and DI0 to DI3 are channels 4 to 7. */
#define PIN_DO0 0U /* active high */
#define PIN_DO1 1U /* active low */
#define PIN_DI0 8U /* pull-up, active low */

static const struct device *const gpio = DEVICE_DT_GET(DT_NODELABEL(gpio0));

static void *setup(void) {
  zassert_equal(zplc_hal_init(), ZPLC_HAL_OK, "the channels of the overlay configure");
  return NULL;
}

#ifndef CONFIG_ZPLC_HIL_PINS

ZTEST(hil_pins, test_a_shipped_output_is_an_output_only) {
  gpio_flags_t flags = 0U;

  zassert_ok(gpio_emul_flags_get(gpio, PIN_DO0, &flags));
  zassert_equal(flags & (GPIO_OUTPUT | GPIO_INPUT), GPIO_OUTPUT, "the input buffer of an output is the HIL image's alone");
}

#else

#include <zplc_hil_pins.h>

#define CH_DO0 0U
#define CH_DO1 1U
#define CH_DO2 2U /* no node in the devicetree */
#define CH_DI0 4U
#define CH_DI1 5U
#define CH_DI2 6U /* no resistor */
#define CH_DI3 7U /* no node in the devicetree */

static void before(void *fixture) {
  ARG_UNUSED(fixture);
  zplc_hil_pins_restore();
  (void)zplc_hal_gpio_write(CH_DO0, 0U);
  (void)zplc_hal_gpio_write(CH_DO1, 0U);
  memset(zplc_mem_get_region(ZPLC_MEM_OPI_BASE), 0, 4U);
  memset(zplc_mem_get_region(ZPLC_MEM_IPI_BASE), 0, 4U);
}

static zplc_hil_pins_t probe(void) {
  zplc_hil_pins_t pins;

  zassert_ok(zplc_hil_pins_read(&pins));
  return pins;
}

ZTEST(hil_pins, test_an_output_is_read_at_its_pin) {
  zplc_hil_pins_t pins;
  gpio_flags_t flags = 0U;

  zassert_ok(gpio_emul_flags_get(gpio, PIN_DO0, &flags));
  zassert_equal(flags & (GPIO_OUTPUT | GPIO_INPUT), GPIO_OUTPUT | GPIO_INPUT, "output and input at once");

  zassert_equal(zplc_hal_gpio_write(CH_DO0, 1U), ZPLC_HAL_OK);
  pins = probe();
  zassert_equal(pins.level & BIT(CH_DO0), BIT(CH_DO0), "the level of the pin");
  zassert_equal(pins.image & BIT(CH_DO0), 0U, "and not the bit of the image, which nobody wrote");
  zassert_equal(pins.level & BIT(CH_DO1), 0U, "the other output does not move");

  /* A pin held low from outside: the output register still says 1, the pin does not. */
  zassert_ok(gpio_emul_input_set(gpio, PIN_DO0, 0));
  zassert_equal(gpio_emul_output_get(gpio, PIN_DO0), 1);
  zassert_equal(probe().level & BIT(CH_DO0), 0U, "what is read is the pin, not what was written to it");
}

ZTEST(hil_pins, test_the_image_bit_is_next_to_the_level) {
  zplc_hil_pins_t pins;

  zplc_mem_get_region(ZPLC_MEM_OPI_BASE)[0] = 0x02U;
  zplc_mem_get_region(ZPLC_MEM_IPI_BASE)[0] = 0x01U;
  pins = probe();
  zassert_equal(pins.image, BIT(CH_DO1) | BIT(CH_DI0), "bit n is digital channel n: got %x", pins.image);
  zassert_equal(pins.level & BIT(CH_DO1), 0U, "image on, pin off: both are told");
  zassert_equal(pins.outputs, 4U);
  zassert_equal(pins.channels, 8U);
}

ZTEST(hil_pins, test_polarity_is_the_one_of_the_channel) {
  zplc_hil_pins_t pins = probe();

  zassert_equal(pins.level & BIT(CH_DO1), 0U, "an active-low output that is off");
  zassert_equal(pins.raw & BIT(CH_DO1), BIT(CH_DO1), "has its pin high");
  zassert_equal(zplc_hal_gpio_write(CH_DO1, 1U), ZPLC_HAL_OK);
  pins = probe();
  zassert_equal(pins.level & BIT(CH_DO1), BIT(CH_DO1));
  zassert_equal(pins.raw & BIT(CH_DO1), 0U);
}

ZTEST(hil_pins, test_a_channel_with_no_pin_says_so) {
  const zplc_hil_pins_t pins = probe();

  zassert_equal(pins.unread, BIT(CH_DO2) | BIT(3) | BIT(CH_DI3), "a level nobody read is not a 0: got %x", pins.unread);
}

ZTEST(hil_pins, test_the_resistor_of_an_input_moves_it_and_comes_back) {
  zplc_hil_pins_t pins = probe();
  uint8_t value = 0xFFU;

  zassert_equal(pins.pull_up, BIT(CH_DI0));
  zassert_equal(pins.pull_down, BIT(CH_DI1));
  zassert_equal(pins.switched, 0U);
  zassert_equal(pins.level & BIT(CH_DI0), 0U, "active low, pulled up: off");

  zassert_ok(zplc_hil_pin_pull(CH_DI0, ZPLC_HIL_PULL_DOWN));
  pins = probe();
  zassert_equal(pins.raw & BIT(CH_DI0), 0U);
  zassert_equal(pins.level & BIT(CH_DI0), BIT(CH_DI0), "active low, pulled down: on");
  zassert_equal(pins.pull_down & BIT(CH_DI0), BIT(CH_DI0));
  zassert_equal(pins.pull_up & BIT(CH_DI0), 0U);
  zassert_equal(pins.switched, BIT(CH_DI0));
  zassert_equal(zplc_hal_gpio_read(CH_DI0, &value), ZPLC_HAL_OK);
  zassert_equal(value, 1U, "the scan reads the same: %%IX changes with nothing wired");

  zplc_hil_pins_restore();
  pins = probe();
  zassert_equal(pins.level & BIT(CH_DI0), 0U);
  zassert_equal(pins.pull_up & BIT(CH_DI0), BIT(CH_DI0), "back to the resistor of the profile");
  zassert_equal(pins.switched, 0U);

  zassert_ok(zplc_hil_pin_pull(CH_DI1, ZPLC_HIL_PULL_UP));
  zassert_equal(probe().level & BIT(CH_DI1), BIT(CH_DI1), "active high, pulled up: on");
  zassert_ok(zplc_hil_pin_pull(CH_DI1, ZPLC_HIL_PULL_PROFILE));
  zassert_equal(probe().level & BIT(CH_DI1), 0U);
  zassert_equal(probe().switched, 0U);
}

ZTEST(hil_pins, test_one_input_at_a_time) {
  zplc_hil_pins_t pins;

  zassert_ok(zplc_hil_pin_pull(CH_DI0, ZPLC_HIL_PULL_DOWN));
  zassert_ok(zplc_hil_pin_pull(CH_DI1, ZPLC_HIL_PULL_UP));
  pins = probe();
  zassert_equal(pins.switched, BIT(CH_DI1), "the input that was switched before went back");
  zassert_equal(pins.pull_up & BIT(CH_DI0), BIT(CH_DI0));
}

ZTEST(hil_pins, test_the_resistor_the_profile_has_is_not_a_switch) {
  zassert_ok(zplc_hil_pin_pull(CH_DI0, ZPLC_HIL_PULL_UP));
  zassert_equal(probe().switched, 0U);
}

ZTEST(hil_pins, test_what_has_no_resistor_to_switch_is_refused) {
  gpio_flags_t before_flags = 0U;
  gpio_flags_t after_flags = 0U;

  zassert_ok(gpio_emul_flags_get(gpio, PIN_DO0, &before_flags));
  zassert_equal(zplc_hil_pin_pull(CH_DO0, ZPLC_HIL_PULL_DOWN), -EPERM, "an output");
  zassert_ok(gpio_emul_flags_get(gpio, PIN_DO0, &after_flags));
  zassert_equal(before_flags, after_flags, "and it was not touched");
  zassert_equal(zplc_hil_pin_pull(CH_DI2, ZPLC_HIL_PULL_DOWN), -ENOTSUP, "an input whose profile has no resistor");
  zassert_equal(zplc_hil_pin_pull(CH_DI3, ZPLC_HIL_PULL_DOWN), -ENODEV, "a channel with no pin");
  zassert_equal(zplc_hil_pin_pull(8U, ZPLC_HIL_PULL_DOWN), -ENOENT, "no such channel");
  zassert_equal(zplc_hil_pin_pull(CH_DI0, (zplc_hil_pull_t)7), -EINVAL, "no such resistor");
  zassert_equal(probe().switched, 0U);
}

#endif /* CONFIG_ZPLC_HIL_PINS */

#ifdef CONFIG_ZPLC_HIL_PINS
ZTEST_SUITE(hil_pins, NULL, setup, before, NULL, NULL);
#else
ZTEST_SUITE(hil_pins, NULL, setup, NULL, NULL, NULL);
#endif
