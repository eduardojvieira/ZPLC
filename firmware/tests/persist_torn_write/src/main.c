/*
 * The power goes out in the middle of a record, on the store of a board with 128 KB flash sectors.
 *
 * The Nucleo-H743ZI keeps its records in ZMS. Its flash is written in blocks of 32 bytes, and the driver refuses to
 * write a block that is not erased; the flash simulator refuses it too, and boards/ gives it the same blocks and the same
 * three sectors of 128 KB. The cut is made inside the simulator: after a number of bytes nothing else reaches the flash,
 * and the store is mounted again as at the next start.
 *
 * What must hold after every cut: each record reads as it was, or as the new value when the cut came after it, and the
 * next save works. This is simulator evidence: it does not show what a cut leaves in a block of a real flash.
 */
#include <stdio.h>
#include <string.h>

#include <zephyr/device.h>
#include <zephyr/drivers/flash.h>
#include <zephyr/drivers/flash/flash_simulator.h>
#include <zephyr/storage/flash_map.h>
#include <zephyr/ztest.h>

#include <zplc_hal.h>
#include <zplc_test_hooks.h>

#define RECORDS 12U
#define LARGEST 1024U

static uint8_t *flash_bytes;
static long bytes_left = -1; /* before the power goes out; below 0, it does not */

static int write_byte(const struct device *dev, off_t offset, uint8_t data) {
  ARG_UNUSED(dev);
  if (bytes_left == 0) {
    return flash_bytes[offset];
  }
  if (bytes_left > 0) {
    bytes_left--;
  }
  return data;
}

static int erase_unit(const struct device *dev, off_t offset) {
  struct flash_pages_info page;

  if (bytes_left != 0) {
    zassert_ok(flash_get_page_info_by_offs(dev, offset, &page));
    memset(flash_bytes + offset, 0xFF, page.size);
  }
  return 0;
}

/* The next start of the board, with the power back. */
static void restart(void) {
  bytes_left = -1;
  zplc_hal_persist_test_restart();
}

static uint8_t saved[RECORDS][LARGEST];
static size_t saved_length[RECORDS];

static zplc_hal_result_t save(unsigned record, const uint8_t *data, size_t length) {
  char key[8];

  (void)snprintf(key, sizeof(key), "cfg_%02u", record);
  return zplc_hal_persist_save(key, data, length);
}

static bool reads(unsigned record, const uint8_t *data, size_t length) {
  static uint8_t back[LARGEST];
  char key[8];

  (void)snprintf(key, sizeof(key), "cfg_%02u", record);
  memset(back, 0, sizeof(back));
  return zplc_hal_persist_load(key, back, sizeof(back)) == ZPLC_HAL_OK && memcmp(back, data, length) == 0;
}

static void *suite_setup(void) {
  static const struct flash_simulator_cb callbacks = {.write_byte = write_byte, .erase_unit = erase_unit};
  const struct device *flash = PARTITION_DEVICE(zplc_nvs_partition);
  size_t size;

  flash_bytes = flash_simulator_get_memory(flash, &size);
  flash_simulator_set_callbacks(flash, &callbacks);
  zassert_equal(flash_get_parameters(flash)->write_block_size, 32U, "the blocks of the Nucleo-H743ZI");
  zassert_equal(zplc_hal_init(), ZPLC_HAL_OK, "HAL init");
  return NULL;
}

/* A cut at every eighth byte of one record: 1000 bytes of data and the 32 of its entry in the table. */
ZTEST(persist_torn_write, test_a_save_works_after_a_cut_at_any_byte_of_a_record) {
  static uint8_t before[1000];
  static uint8_t after[1000];
  bool saw_before = false;
  bool saw_after = false;

  for (long cut = 0; cut <= 1100; cut += 8) {
    memset(before, 0x11 + (int)(cut / 8), sizeof(before));
    memset(after, 0x22 + (int)(cut / 8), sizeof(after));
    zassert_equal(save(0U, before, sizeof(before)), ZPLC_HAL_OK, "the save before the cut at byte %ld", cut);
    bytes_left = cut;
    (void)save(0U, after, sizeof(after));
    restart();
    if (reads(0U, after, sizeof(after))) {
      saw_after = true;
    } else {
      zassert_true(reads(0U, before, sizeof(before)), "cut at byte %ld: the old record is whole", cut);
      saw_before = true;
    }
    zassert_equal(save(0U, after, sizeof(after)), ZPLC_HAL_OK, "cut at byte %ld: the next save works", cut);
    restart();
    zassert_true(reads(0U, after, sizeof(after)), "cut at byte %ld: and is there at the next start", cut);
  }
  zassert_true(saw_before && saw_after, "both occur");
}

/* Many starts, each ended by a cut at any byte of any save, through the garbage collection and the erase of the sectors. */
ZTEST(persist_torn_write, test_no_record_is_lost_in_a_thousand_cuts) {
  static uint8_t data[LARGEST];
  uint32_t random = 1U;

  for (unsigned start = 0U; start < 1000U; start++) {
    unsigned record = 0U;
    size_t length = 0U;
    unsigned saves;

    random = random * 1103515245U + 12345U;
    saves = 1U + (random >> 16) % 12U;
    for (unsigned index = 0U; index < saves; index++) {
      random = random * 1103515245U + 12345U;
      record = (random >> 16) % RECORDS;
      length = 1U + (random >> 8) % LARGEST;
      memset(data, (int)(random >> 24), length);
      if (index + 1U == saves) {
        bytes_left = (long)((random >> 4) % 2000U);
        (void)save(record, data, length);
      } else {
        zassert_equal(save(record, data, length), ZPLC_HAL_OK, "start %u, save %u", start, index);
        memcpy(saved[record], data, length);
        saved_length[record] = length;
      }
    }
    restart();
    if (reads(record, data, length)) { /* the cut came after the record, or is the same as before it */
      memcpy(saved[record], data, length);
      saved_length[record] = length;
    }
    for (record = 0U; record < RECORDS; record++) {
      zassert_true(saved_length[record] == 0U || reads(record, saved[record], saved_length[record]), "start %u: record %u", start, record);
    }
  }
}

ZTEST_SUITE(persist_torn_write, NULL, suite_setup, NULL, NULL, NULL);
