/**
 * @file zplc_hil_pins.h
 * @brief The pin probe of the HIL image: the level a chip reads at its own pins, and the resistor of an input.
 *
 * SPDX-License-Identifier: MIT
 *
 * Built only with CONFIG_ZPLC_HIL_PINS, which only the HIL image (CONFIG_ZPLC_HIL_IMAGE) and the simulators can have:
 * no shipped image holds any of it. The bench by serial port (tools/hil/serial_bench.py) uses it to compare the process
 * image with the pins of a board that has nothing wired to them.
 *
 * With it an output is configured as output and input at once, so what is read back is the level of the pin and not
 * the value that was written. What it does not see: that the pin of the chip is the one the board prints, anything
 * outside the chip, and the time from a reset until zplc_hal_init() configures the pins, when they are in the reset
 * state of the chip and no firmware runs that could read them.
 */

#ifndef ZPLC_HIL_PINS_H
#define ZPLC_HIL_PINS_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief The digital channels, bit n for HAL gpio channel n: the outputs first and then the inputs, each by image
 *        address (the order of the I/O table).
 */
typedef struct {
  uint32_t uptime_ms; /**< When they were read */
  uint32_t image;     /**< The bit of the process image: OPI for an output, IPI for an input */
  uint32_t level;     /**< The level of the pin as the program sees it: 1 is on, whatever the polarity */
  uint32_t raw;       /**< The electrical level of the pin: 1 is high */
  uint32_t unread;    /**< Channels whose pin could not be read: their other bits say nothing */
  uint32_t pull_up;   /**< Inputs whose internal pull-up is on now */
  uint32_t pull_down; /**< Inputs whose internal pull-down is on now */
  uint32_t switched;  /**< The input whose resistor is not the one of the board profile now */
  uint8_t outputs;    /**< How many of the channels are outputs */
  uint8_t channels;   /**< How many channels there are */
} zplc_hil_pins_t;

/** @brief The internal resistor of an input. */
typedef enum {
  ZPLC_HIL_PULL_PROFILE = 0, /**< The one the board profile gives the pin */
  ZPLC_HIL_PULL_UP = 1,
  ZPLC_HIL_PULL_DOWN = 2
} zplc_hil_pull_t;

/**
 * @brief Read the image and the pins in one critical section, so that every bit is of one instant: no scan runs
 *        between the first and the last.
 *
 * The image bit of an input is what the last scan latched, so it follows its pin one scan later, and only while the
 * program runs.
 *
 * @return 0, or -E2BIG on a board with more than 32 digital channels
 */
int zplc_hil_pins_read(zplc_hil_pins_t *out);

/**
 * @brief Switch the internal resistor of one input. The one switched before goes back to its profile first.
 *
 * The resistor is about 50 kOhm: it moves a pin that has nothing wired, and nothing else.
 *
 * @return 0; -ENOENT for no such channel, -ENODEV for one with no pin, -EPERM for an output, -ENOTSUP for an input
 *         whose profile has no internal resistor, -EINVAL for an unknown @p pull, or the error of the driver
 */
int zplc_hil_pin_pull(uint16_t channel, zplc_hil_pull_t pull);

/** @brief Give the switched input the resistor of its profile again. Harmless when none is. */
void zplc_hil_pins_restore(void);

#ifdef __cplusplus
}
#endif

#endif /* ZPLC_HIL_PINS_H */
