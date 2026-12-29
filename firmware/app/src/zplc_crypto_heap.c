/*
 * SPDX-License-Identifier: MIT
 *
 * The memory of Mbed TLS and PSA Crypto.
 *
 * The allocator of the library (CONFIG_MBEDTLS_ENABLE_HEAP) has no lock, and more than one thread of ZPLC uses it: the MQTT thread
 * makes a SAS token at each attempt to connect, while the start or the cloud worker is in the middle of a handshake. A heap of the
 * kernel locks itself. On the ESP32-S3 it is in the PSRAM.
 */

#include <mbedtls/platform.h>
#include <zephyr/init.h>
#include <zephyr/kernel.h>

#include "zplc_platform_attrs.h"

static EXT_RAM_BSS_ATTR __aligned(8) uint8_t s_memory[CONFIG_ZPLC_CRYPTO_HEAP_SIZE];
static struct k_heap s_heap;

static void *crypto_calloc(size_t count, size_t size) { return k_heap_calloc(&s_heap, count, size, K_NO_WAIT); }

static void crypto_free(void *memory) {
  if (memory != NULL) {
    k_heap_free(&s_heap, memory);
  }
}

/* Before the library starts and takes its first memory (POST_KERNEL, modules/mbedtls/zephyr_init.c). */
static int crypto_heap_init(void) {
  k_heap_init(&s_heap, s_memory, sizeof(s_memory));
  return mbedtls_platform_set_calloc_free(crypto_calloc, crypto_free);
}

SYS_INIT(crypto_heap_init, POST_KERNEL, 0);
