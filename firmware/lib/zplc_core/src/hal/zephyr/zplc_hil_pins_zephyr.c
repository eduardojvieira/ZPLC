/**
 * @file zplc_hil_pins_zephyr.c
 * @brief The pin probe of the HIL image (zplc_hil_pins.h), on the GPIO bindings of the board.
 *
 * SPDX-License-Identifier: MIT
 */

#include <errno.h>
#include <string.h>

#include <zephyr/drivers/gpio.h>
#include <zephyr/kernel.h>

#include <zplc_core.h>
#include <zplc_hal.h>
#include <zplc_hil_pins.h>
#include <zplc_isa.h>

#include "zplc_io_zephyr.h"

#define PULLS (GPIO_PULL_UP | GPIO_PULL_DOWN)
#define NOT_SWITCHED UINT16_MAX

/* One instant for the image and the pins is what masking the interrupts gives on one core. */
BUILD_ASSERT(!IS_ENABLED(CONFIG_SMP), "the pin probe reads the image and the pins of one instant on one core only");

/* The scan, a stop and the shell reach the switched resistor from different threads. A GPIO of a chip is a register,
 * so nothing inside waits. */
static struct k_spinlock pins_lock;
static uint16_t switched = NOT_SWITCHED;
static gpio_flags_t switched_pull;

static void restore_locked(void) {
  if (switched != NOT_SWITCHED) {
    /* the same call as the HAL makes at boot */
    (void)gpio_pin_configure_dt(&zplc_io_gpio_bindings[switched].spec, GPIO_INPUT);
    switched = NOT_SWITCHED;
  }
}

static uint32_t image_bits(void) {
  const uint8_t *inputs = zplc_mem_get_region(ZPLC_MEM_IPI_BASE);
  const uint8_t *outputs = zplc_mem_get_region(ZPLC_MEM_OPI_BASE);
  uint32_t bits = 0U;

  for (size_t i = 0U; i < zplc_io_channel_count(); i++) {
    const zplc_io_channel_t *channel = zplc_io_channel_at(i);

    if (channel->kind != ZPLC_IO_KIND_DIGITAL) {
      continue;
    }
    if (zplc_io_image_get(channel->direction == ZPLC_IO_DIR_OUTPUT ? outputs : inputs,
                          channel->direction == ZPLC_IO_DIR_OUTPUT ? ZPLC_MEM_OPI_SIZE : ZPLC_MEM_IPI_SIZE, channel) != 0U) {
      bits |= BIT(channel->hal_channel);
    }
  }
  return bits;
}

int zplc_hil_pins_read(zplc_hil_pins_t *out) {
  k_spinlock_key_t key;

  memset(out, 0, sizeof(*out));
  if (zplc_io_gpio_binding_count > 32U) {
    return -E2BIG;
  }
  out->channels = (uint8_t)zplc_io_gpio_binding_count;

  key = k_spin_lock(&pins_lock);
  out->uptime_ms = k_uptime_get_32();
  out->image = image_bits();
  for (uint16_t channel = 0U; channel < zplc_io_gpio_binding_count; channel++) {
    const struct zplc_io_gpio_binding *binding = &zplc_io_gpio_bindings[channel];
    const gpio_flags_t pull = channel == switched ? switched_pull : (binding->spec.dt_flags & PULLS);
    const int raw =
        binding->spec.port != NULL && gpio_is_ready_dt(&binding->spec) ? gpio_pin_get_raw(binding->spec.port, binding->spec.pin) : -ENODEV;

    if (binding->is_output != 0U) {
      out->outputs++;
    }
    if (raw < 0) {
      out->unread |= BIT(channel);
      continue;
    }
    out->raw |= raw != 0 ? BIT(channel) : 0U;
    out->level |= (raw != 0) != ((binding->spec.dt_flags & GPIO_ACTIVE_LOW) != 0U) ? BIT(channel) : 0U;
    if (binding->is_output == 0U) {
      out->pull_up |= (pull & GPIO_PULL_UP) != 0U ? BIT(channel) : 0U;
      out->pull_down |= (pull & GPIO_PULL_DOWN) != 0U ? BIT(channel) : 0U;
    }
  }
  out->switched = switched != NOT_SWITCHED ? BIT(switched) : 0U;
  k_spin_unlock(&pins_lock, key);
  return 0;
}

int zplc_hil_pin_pull(uint16_t channel, zplc_hil_pull_t pull) {
  const struct zplc_io_gpio_binding *binding;
  gpio_flags_t profile;
  gpio_flags_t wanted;
  k_spinlock_key_t key;
  int rc = 0;

  if (channel >= zplc_io_gpio_binding_count) {
    return -ENOENT;
  }
  binding = &zplc_io_gpio_bindings[channel];
  if (binding->is_output != 0U) {
    return -EPERM;
  }
  if (binding->spec.port == NULL || !gpio_is_ready_dt(&binding->spec)) {
    return -ENODEV;
  }
  profile = binding->spec.dt_flags & PULLS;
  if (profile == 0U) {
    return -ENOTSUP;
  }
  switch (pull) {
  case ZPLC_HIL_PULL_PROFILE:
    wanted = profile;
    break;
  case ZPLC_HIL_PULL_UP:
    wanted = GPIO_PULL_UP;
    break;
  case ZPLC_HIL_PULL_DOWN:
    wanted = GPIO_PULL_DOWN;
    break;
  default:
    return -EINVAL;
  }

  key = k_spin_lock(&pins_lock);
  restore_locked();
  if (wanted != profile) {
    /* everything else of the profile stays, the polarity too */
    rc = gpio_pin_configure(binding->spec.port, binding->spec.pin, (binding->spec.dt_flags & ~PULLS) | wanted | GPIO_INPUT);
    switched = channel;
    switched_pull = wanted;
    if (rc != 0) {
      restore_locked();
    }
  }
  k_spin_unlock(&pins_lock, key);
  return rc;
}

void zplc_hil_pins_restore(void) {
  k_spinlock_key_t key = k_spin_lock(&pins_lock);

  restore_locked();
  k_spin_unlock(&pins_lock, key);
}
