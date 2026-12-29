/*
 * The time of a board: a TLS session is refused until it is known, and a time server that answers also sets the clock that Mbed TLS
 * reads for the dates of a certificate. zplc_time.c is the product's own file; the server is a thread of this program on the
 * loopback interface.
 */
#include <errno.h>
#include <string.h>

#include <zephyr/kernel.h>
#include <zephyr/net/socket.h>
#include <zephyr/sys/clock.h>
#include <zephyr/sys/byteorder.h>
#include <zephyr/ztest.h>

#include "zplc_config.h"
#include "zplc_time.h"

#define NOW_S 1798761600 /* 2027-01-01 */
#define UNIX_TO_NTP 2208988800U

static bool ntp_enabled;
bool zplc_config_get_ntp_enabled(void) { return ntp_enabled; }
void zplc_config_get_ntp_server(char *buf, size_t len) {
  strncpy(buf, "127.0.0.1", len - 1U);
  buf[len - 1U] = '\0';
}

static void server_main(void *a, void *b, void *c) {
  struct sockaddr_in addr = {.sin_family = AF_INET, .sin_port = htons(123), .sin_addr = INADDR_LOOPBACK_INIT};
  int fd = zsock_socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
  struct sockaddr_in peer;
  uint8_t packet[48];

  ARG_UNUSED(a);
  ARG_UNUSED(b);
  ARG_UNUSED(c);
  (void)zsock_bind(fd, (struct sockaddr *)&addr, sizeof(addr));
  while (1) {
    socklen_t length = sizeof(peer);

    if (zsock_recvfrom(fd, packet, sizeof(packet), 0, (struct sockaddr *)&peer, &length) != (ssize_t)sizeof(packet)) {
      continue;
    }
    memcpy(&packet[24], &packet[40], 8U); /* the question, as the answer names it */
    packet[0] = (3U << 3) | 4U;           /* version 3, a server */
    packet[1] = 1U;                       /* stratum */
    sys_put_be32((uint32_t)NOW_S + UNIX_TO_NTP, &packet[40]);
    sys_put_be32(0U, &packet[44]);
    (void)zsock_sendto(fd, packet, sizeof(packet), 0, (struct sockaddr *)&peer, length);
  }
}
K_THREAD_DEFINE(server, 4096, server_main, NULL, NULL, NULL, 5, 0, 0);

/* What time() of the C library of a board reads (lib/libc/common/source/time/time.c); on native_sim time() is the host's. */
static int64_t clock_s(void) {
  struct timespec now;

  zassert_ok(sys_clock_gettime(SYS_CLOCK_REALTIME, &now));
  return now.tv_sec;
}

ZTEST(time_sync, test_a_tls_session_waits_for_the_time_and_then_the_clock_is_right) {
  ntp_enabled = false;
  zassert_equal(zplc_time_resync(), -EPERM, "a server that is off is not asked, and that is no success");
  zassert_equal(zplc_time_require(), -EAGAIN, "NTP is off, as it is by default");
  zassert_true(clock_s() < 60, "and the clock is still in 1970");

  ntp_enabled = true;
  zassert_ok(zplc_time_require(), "it asks for the time by itself");
  zassert_within(clock_s(), NOW_S, 5, "the clock of the certificates");
  zassert_within(zplc_time_get_unix_ms() / 1000, NOW_S, 5, "and the one of the messages");

  ntp_enabled = false;
  zassert_ok(zplc_time_require(), "once known it stays known");
}

ZTEST_SUITE(time_sync, NULL, NULL, NULL, NULL, NULL);
