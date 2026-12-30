/*
 * COM-006: the MQTT client of the controller, and the blocks that use it, against a broker written for the test.
 *
 * zplc_mqtt.c and the handlers of the communication blocks are the files a board runs. The broker is a thread of
 * this test on the loopback interface of the network stack: it answers a CONNECT, a SUBSCRIBE and a PUBLISH, and
 * it can be made to stay silent, to refuse, to drop the connection and to deliver a message. Like a real one it counts
 * the messages of QoS 1 and 2 that the client has not confirmed, and sends no other while they are at its limit. A
 * double proves the behaviour of the blocks and of the protocol; it does not prove that a real broker accepts it.
 */
#include <errno.h>
#include <string.h>

#include <zephyr/kernel.h>
#include <zephyr/net/net_if.h>
#include <zephyr/net/net_ip.h>
#include <zephyr/net/socket.h>
#include <zephyr/ztest.h>

#include <zplc_comm_dispatch.h>
#include <zplc_core.h>
#include <zplc_exchange.h>
#include <zplc_hal.h>
#include <zplc_isa.h>
#include <zplc_loader.h>

#include "zplc_comm_fb_access.h"
#include "zplc_comm_mqtt_handler.h"
#include "zplc_config.h"
#include "zplc_mqtt_fb.h"

int zplc_mqtt_init(void);
int zplc_comm_cloud_handler_init(void);

/* ---- what the client links against and the real core does not give ---- */
int zplc_azure_sas_generate(const char *hub, const char *device, const char *key, uint32_t expiry_s, char *out, size_t out_len) {
  ARG_UNUSED(hub);
  ARG_UNUSED(device);
  ARG_UNUSED(key);
  ARG_UNUSED(expiry_s);
  strncpy(out, "SharedAccessSignature test", out_len);
  return 0;
}
int64_t zplc_time_get_unix_ms(void) { return 1700000000000LL; }

#define PORT 18830

/* ---- the broker double ---- */
enum bmode { B_GOOD, B_NO_CONNACK, B_REFUSE, B_LATE };
static volatile enum bmode bmode;
static volatile bool drop_now;
static volatile int connects;
static volatile int closings; /* sessions that the client ended, not this broker */
static volatile int goodbyes; /* DISCONNECT packets */
/* A message that goes in two parts: all but the end of its payload, and that end. */
static volatile enum { HALF_NONE, HALF_FIRST, HALF_REST } half;
static volatile int publishes;
static volatile int subscribes;
static char last_topic[128];
static char last_payload[128];
static char last_filter[128];
static volatile int inject_pending;
static char inject_topic[128];
static char inject_payload[64];
static volatile uint8_t inject_qos;
static volatile uint8_t last_filter_qos;
/* The messages of QoS 1 and 2 on their way, by identifier: a broker sends no other while all of them are taken, and an
 * identifier is free again only when its exchange has ended. */
#define IN_FLIGHT 3U
#define STRAY_ID 77U
enum flight { F_FREE, F_SENT_1, F_SENT_2, F_RELEASED };
static volatile uint8_t flights[IN_FLIGHT + 1U];
static volatile int confirmed;
static volatile int out_of_order;
/* How the next message goes: several in one segment, each with the last digit one higher; or one that is sent again with
 * its identifier before the PUBREL. And a PUBREL for a message that this broker never sent. */
static volatile uint8_t inject_count = 1U;
static volatile bool inject_repeat;
static volatile int receipts_to_hold;
static volatile uint8_t inject_release;
static volatile int stray_ended;
static struct k_thread broker_thread;
static K_THREAD_STACK_DEFINE(broker_stack, 6144);

static void send_all(int conn, const uint8_t *b, size_t n) { (void)zsock_send(conn, b, n, 0); }

/* The client answers for message `id`: the exchange goes from `from` to `to`, and any other step is an error of it. */
static bool step_flight(uint16_t id, enum flight from, enum flight to) {
  if (id == 0U || id > IN_FLIGHT || flights[id] != (uint8_t)from) {
    out_of_order++;
    return false;
  }
  flights[id] = (uint8_t)to;
  confirmed += to == F_FREE ? 1 : 0;
  return true;
}

static void handle(int conn, const uint8_t *p, size_t len, bool *v5) {
  const uint8_t type = p[0] >> 4;
  size_t i = 1U;
  uint32_t rl = 0U, mult = 1U;

  do {
    rl += (p[i] & 0x7FU) * mult;
    mult *= 128U;
  } while (p[i++] & 0x80U);
  const uint8_t *body = p + i;

  ARG_UNUSED(len);
  switch (type) {
  case 1: { /* CONNECT: protocol name length 2 + 4, then the level */
    uint8_t ack[5] = {0x20, 0x02, 0, 0, 0};
    size_t n = 4U;

    *v5 = body[6] == 5U;
    connects++;
    memset((void *)flights, 0, sizeof(flights)); /* a clean session */
    if (bmode == B_NO_CONNACK) {
      return;
    }
    if (bmode == B_LATE) {
      k_msleep(1500);
    }
    if (bmode == B_REFUSE) {
      ack[3] = *v5 ? 0x87 : 0x05;
    }
    if (*v5) {
      ack[1] = 3U;
      n = 5U;
    }
    send_all(conn, ack, n);
    break;
  }
  case 3: { /* PUBLISH */
    const uint8_t qos = (p[0] >> 1) & 3U;
    uint16_t tl = (uint16_t)((body[0] << 8) | body[1]);
    size_t o = 2U + tl;
    uint16_t id = 0U;

    memset(last_topic, 0, sizeof(last_topic));
    memcpy(last_topic, body + 2, tl < sizeof(last_topic) - 1U ? tl : sizeof(last_topic) - 1U);
    if (qos > 0U) {
      id = (uint16_t)((body[o] << 8) | body[o + 1]);
      o += 2U;
    }
    if (*v5) {
      o += 1U + body[o];
    }
    memset(last_payload, 0, sizeof(last_payload));
    if (rl >= o) {
      size_t pl = rl - o;

      memcpy(last_payload, body + o, pl < sizeof(last_payload) - 1U ? pl : sizeof(last_payload) - 1U);
    }
    publishes++;
    if (qos == 1U) {
      uint8_t ack[4] = {0x40, 0x02, (uint8_t)(id >> 8), (uint8_t)id};

      send_all(conn, ack, 4U);
    }
    break;
  }
  case 4: /* PUBACK */
    (void)step_flight((uint16_t)((body[0] << 8) | body[1]), F_SENT_1, F_FREE);
    break;
  case 5: /* PUBREC, answered with PUBREL */
    if (receipts_to_hold > 0) {
      receipts_to_hold--; /* the same message is still on its way again */
    } else if (step_flight((uint16_t)((body[0] << 8) | body[1]), F_SENT_2, F_RELEASED)) {
      const uint8_t release[4] = {0x62, 0x02, body[0], body[1]};

      send_all(conn, release, 4U);
    }
    break;
  case 7: /* PUBCOMP */
    if (body[0] == 0U && body[1] == STRAY_ID) {
      stray_ended++;
    } else {
      (void)step_flight((uint16_t)((body[0] << 8) | body[1]), F_RELEASED, F_FREE);
    }
    break;
  case 8: { /* SUBSCRIBE */
    uint16_t id = (uint16_t)((body[0] << 8) | body[1]);
    size_t o = 2U + (*v5 ? 1U + body[2] : 0U);
    uint16_t fl = (uint16_t)((body[o] << 8) | body[o + 1]);
    uint8_t ack[6] = {0x90, 3, (uint8_t)(id >> 8), (uint8_t)id, 0, 0};
    size_t n = 5U;

    memset(last_filter, 0, sizeof(last_filter));
    memcpy(last_filter, body + o + 2, fl < sizeof(last_filter) - 1U ? fl : sizeof(last_filter) - 1U);
    last_filter_qos = body[o + 2U + fl] & 3U;
    subscribes++;
    if (*v5) {
      ack[1] = 4U;
      ack[4] = 0U; /* no properties */
      n = 6U;
    }
    ack[n - 1U] = last_filter_qos; /* granted as asked */
    send_all(conn, ack, n);
    break;
  }
  case 14:
    goodbyes++;
    break;
  case 12: {
    const uint8_t pong[2] = {0xD0, 0};

    send_all(conn, pong, 2U);
    break;
  }
  default:
    break;
  }
}

/* Writes the message at `out`, its payload with `more` added to the last character, and returns its length. */
static size_t put_publish(uint8_t *out, uint8_t id, bool v5, uint8_t more) {
  size_t tl = strlen(inject_topic), pl = strlen(inject_payload), o = 0U;
  size_t rl = 2U + tl + (inject_qos != 0U ? 2U : 0U) + (v5 ? 1U : 0U) + pl;

  out[o++] = (uint8_t)(0x30U | (inject_qos << 1));
  out[o++] = (uint8_t)rl;
  out[o++] = (uint8_t)(tl >> 8);
  out[o++] = (uint8_t)tl;
  memcpy(out + o, inject_topic, tl);
  o += tl;
  if (inject_qos != 0U) {
    out[o++] = 0U;
    out[o++] = id;
  }
  if (v5) {
    out[o++] = 0U;
  }
  memcpy(out + o, inject_payload, pl);
  o += pl;
  out[o - 1U] += more;
  return o;
}

/* Sends what waits, in one segment; false when the client holds as many unconfirmed messages as the broker allows. */
static bool deliver(int conn, bool v5) {
  uint8_t out[400];
  uint8_t ids[IN_FLIGHT] = {0};
  size_t o = 0U;
  uint8_t found = 0U;

  for (uint8_t id = 1U; inject_qos != 0U && id <= IN_FLIGHT && found < inject_count; id++) {
    if (flights[id] == F_FREE) {
      ids[found++] = id;
    }
  }
  if (inject_qos != 0U && found < inject_count) {
    return false;
  }
  for (uint8_t i = 0U; i < inject_count; i++) {
    if (inject_qos != 0U) {
      flights[ids[i]] = inject_qos == 1U ? F_SENT_1 : F_SENT_2;
    }
    o += put_publish(out + o, ids[i], v5, i);
  }
  if (inject_repeat) {
    receipts_to_hold = 1;
    memcpy(out + o, out, o);
    out[o] |= 0x08U; /* DUP */
    o *= 2U;
  }
  send_all(conn, out, o);
  return true;
}

static void broker(void *a, void *b, void *c) {
  struct sockaddr_in addr = {0};
  int listener, one = 1;

  ARG_UNUSED(a);
  ARG_UNUSED(b);
  ARG_UNUSED(c);
  listener = zsock_socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  zsock_setsockopt(listener, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
  addr.sin_family = AF_INET;
  addr.sin_port = htons(PORT);
  zsock_inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);
  if (zsock_bind(listener, (struct sockaddr *)&addr, sizeof(addr)) < 0 || zsock_listen(listener, 2) < 0) {
    return;
  }
  for (;;) {
    struct zsock_pollfd lf = {.fd = listener, .events = ZSOCK_POLLIN};
    int conn;
    bool v5 = false;

    if (zsock_poll(&lf, 1, 50) <= 0) {
      continue;
    }
    conn = zsock_accept(listener, NULL, NULL);
    if (conn < 0) {
      continue;
    }
    drop_now = false;
    while (!drop_now) {
      struct zsock_pollfd cf = {.fd = conn, .events = ZSOCK_POLLIN};
      uint8_t buf[600];
      int n;

      if (inject_pending && deliver(conn, v5)) {
        inject_pending = 0;
      }
      if (half != HALF_NONE) {
        uint8_t whole[300];
        const size_t all = put_publish(whole, 0U, v5, 0U);

        if (half == HALF_FIRST) {
          send_all(conn, whole, all - 2U);
        } else {
          send_all(conn, whole + all - 2U, 2U);
        }
        half = HALF_NONE;
      }
      if (inject_release != 0U) {
        const uint8_t release[4] = {0x62, 0x02, 0, inject_release};

        send_all(conn, release, 4U);
        inject_release = 0U;
      }
      if (zsock_poll(&cf, 1, 20) <= 0) {
        continue;
      }
      n = (int)zsock_recv(conn, buf, sizeof(buf), 0);
      if (n <= 0) {
        closings++;
        break;
      }
      for (size_t at = 0U; at + 2U <= (size_t)n;) { /* several packets may arrive in one read */
        size_t j = at + 1U, total;
        uint32_t rem = 0U, m = 1U;

        do {
          rem += (buf[j] & 0x7FU) * m;
          m *= 128U;
        } while (buf[j++] & 0x80U);
        total = (j - at) + rem;
        if (at + total > (size_t)n) {
          break;
        }
        handle(conn, buf + at, total, &v5);
        at += total;
      }
    }
    zsock_close(conn);
  }
}

/* ---- blocks ---- */
#define STRING_ROOM ((uint16_t)(ZPLC_STRING_DATA_OFFSET + ZPLC_STRING_DEFAULT_SIZE + 1))
#define BUSY(m) ((m)[1])
#define DONE(m) ((m)[2])
#define ERR(m) ((m)[3])

static uint8_t con[ZPLC_COMM_MQTT_CONNECT_SIZE];
static uint8_t pub[ZPLC_COMM_MQTT_PUBLISH_SIZE];
static uint8_t sub[ZPLC_COMM_MQTT_SUBSCRIBE_SIZE];

static void scan(zplc_comm_fb_kind_t kind, uint8_t *b) { zassert_ok(zplc_comm_fb_exec(kind, b, zplc_comm_fb_size(kind)), "dispatch"); }

static uint32_t status_of(const uint8_t *b) {
  return (uint32_t)b[4] | ((uint32_t)b[5] << 8) | ((uint32_t)b[6] << 16) | ((uint32_t)b[7] << 24);
}

static void set_text(zplc_comm_fb_kind_t kind, uint8_t *b, unsigned off, const char *t) {
  zassert_equal(zplc_fb_string_set(b, zplc_comm_fb_size(kind), (uint16_t)off, STRING_ROOM, (const uint8_t *)t, strlen(t)), strlen(t),
                "string");
}

/* Scan until `cond` holds, at most `ms`. */
#define WAIT(kind, b, cond, ms)           \
  ({                                      \
    int64_t end_ = k_uptime_get() + (ms); \
    bool ok_ = false;                     \
    for (;;) {                            \
      scan(kind, b);                      \
      if (cond) {                         \
        ok_ = true;                       \
        break;                            \
      }                                   \
      if (k_uptime_get() > end_) {        \
        break;                            \
      }                                   \
      k_msleep(10);                       \
    }                                     \
    ok_;                                  \
  })

static void *setup(void) {
  k_thread_create(&broker_thread, broker_stack, K_THREAD_STACK_SIZEOF(broker_stack), broker, NULL, NULL, NULL, K_PRIO_PREEMPT(7), 0,
                  K_NO_WAIT);
  k_msleep(100);
  zplc_config_set_mqtt_broker("127.0.0.1");
  zplc_config_set_mqtt_port(PORT);
  zplc_config_set_mqtt_client_id("dev1");
  zplc_config_set_mqtt_profile(ZPLC_MQTT_PROFILE_GENERIC_BROKER);
  zplc_config_set_mqtt_protocol(ZPLC_MQTT_PROTOCOL_3_1_1);
  zplc_config_set_mqtt_security(ZPLC_MQTT_SECURITY_NONE);
  zplc_config_set_mqtt_transport(ZPLC_MQTT_TRANSPORT_TCP);
  zplc_config_set_mqtt_keepalive_sec(30);
  zplc_config_set_mqtt_publish_interval_ms(600000);
  zplc_config_set_mqtt_lwt_enabled(false);
  zplc_config_set_mqtt_clean_session(true);
  zplc_config_set_mqtt_enabled(true);
  zassert_ok(zplc_core_init(), "core");
  zassert_ok(zplc_exchange_init(NULL), "exchange");
  zassert_ok(zplc_comm_mqtt_handler_init(), "mqtt handler");
  zassert_ok(zplc_comm_cloud_handler_init(), "cloud handler");
  zassert_ok(zplc_mqtt_init(), "client");
  return NULL;
}

static void before(void *f) {
  ARG_UNUSED(f);
  memset(con, 0, sizeof(con));
  memset(pub, 0, sizeof(pub));
  memset(sub, 0, sizeof(sub));
  zplc_comm_fb_reset(ZPLC_COMM_FB_MQTT_CONNECT, con, sizeof(con));
  zplc_comm_fb_reset(ZPLC_COMM_FB_MQTT_PUBLISH, pub, sizeof(pub));
  zplc_comm_fb_reset(ZPLC_COMM_FB_MQTT_SUBSCRIBE, sub, sizeof(sub));
}

/* The session is up with the broker in its good mode, whatever an earlier test did. */
static void session_up(void) {
  bmode = B_GOOD;
  zplc_mqtt_request_backoff_reset();
  con[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, DONE(con) == 1U, 30000), "the session comes up");
  con[0] = 0U;
  scan(ZPLC_COMM_FB_MQTT_CONNECT, con);
}

/* The end of a DHCP lease removes the address, and Zephyr leaves its bytes in the table of the interface.
 * This runs first: a connection holds the address it uses. */
ZTEST(mqtt_broker_double, test_0_an_address_that_was_removed_is_not_reported) {
  struct net_if *iface = net_if_get_default();
  struct net_in_addr address;
  char text[NET_IPV4_ADDR_LEN];
  zplc_hal_result_t after;

  zassert_equal(zplc_hal_net_get_ip(text, sizeof(text)), ZPLC_HAL_OK);
  zassert_ok(net_addr_pton(NET_AF_INET, text, &address), "%s", text);
  zassert_true(net_if_ipv4_addr_rm(iface, &address));
  after = zplc_hal_net_get_ip(text, sizeof(text));
  zassert_not_null(net_if_ipv4_addr_add(iface, &address, NET_ADDR_MANUAL, 0));

  zassert_not_equal(after, ZPLC_HAL_OK, "the board still says %s", text);
  zassert_equal(text[0], '\0');
}

ZTEST(mqtt_broker_double, test_a_connect_reports_the_session) {
  int before_connects = connects;

  session_up();
  zassert_true(connects >= 1 && connects >= before_connects, "the broker saw the client connect");
}

ZTEST(mqtt_broker_double, test_b_a_message_is_published_once_per_request) {
  int n;

  session_up();
  set_text(ZPLC_COMM_FB_MQTT_PUBLISH, pub, ZPLC_COMM_MQTT_PUBLISH_TOPIC_OFFSET, "plant/a");
  set_text(ZPLC_COMM_FB_MQTT_PUBLISH, pub, ZPLC_COMM_MQTT_PUBLISH_PAYLOAD_OFFSET, "hello");
  n = publishes;
  pub[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_PUBLISH, pub, DONE(pub) == 1U, 5000), "done");
  k_msleep(300);
  for (int i = 0; i < 20; i++) {
    scan(ZPLC_COMM_FB_MQTT_PUBLISH, pub);
    k_msleep(5);
  }
  zassert_equal(publishes, n + 1, "one message on the wire for a held enable");
  zassert_str_equal(last_topic, "plant/a", "topic");
  zassert_str_equal(last_payload, "hello", "payload");
  pub[0] = 0U;
  scan(ZPLC_COMM_FB_MQTT_PUBLISH, pub);
  pub[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_PUBLISH, pub, DONE(pub) == 1U, 5000), "second request");
  k_msleep(300);
  zassert_equal(publishes, n + 2, "a new rising edge is one more message");
}

ZTEST(mqtt_broker_double, test_c_a_subscription_delivers_a_message_for_one_scan) {
  session_up();
  set_text(ZPLC_COMM_FB_MQTT_SUBSCRIBE, sub, ZPLC_COMM_MQTT_SUBSCRIBE_TOPIC_OFFSET, "plant/in");
  sub[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_SUBSCRIBE, sub, subscribes > 0 && DONE(sub) == 1U, 5000), "subscribed");
  zassert_str_equal(last_filter, "plant/in", "the filter reached the broker");
  strcpy(inject_topic, "plant/in");
  strcpy(inject_payload, "go");
  inject_pending = 1;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_SUBSCRIBE, sub, sub[ZPLC_COMM_MQTT_SUBSCRIBE_VALID_OFFSET] == 1U, 5000), "the message is valid");
  scan(ZPLC_COMM_FB_MQTT_SUBSCRIBE, sub);
  zassert_equal(sub[ZPLC_COMM_MQTT_SUBSCRIBE_VALID_OFFSET], 0U, "valid for one scan only");
}

ZTEST(mqtt_broker_double, test_d_reset_while_busy_sends_nothing) {
  int n;

  session_up();
  set_text(ZPLC_COMM_FB_MQTT_PUBLISH, pub, ZPLC_COMM_MQTT_PUBLISH_TOPIC_OFFSET, "plant/never");
  n = publishes;
  k_sched_lock(); /* the client thread cannot take the request between the scan and the reset */
  pub[0] = 1U;
  scan(ZPLC_COMM_FB_MQTT_PUBLISH, pub);
  zassert_equal(BUSY(pub), 1U, "busy");
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_MQTT_PUBLISH, pub, sizeof(pub)), "reset");
  k_sched_unlock();
  pub[0] = 0U;
  k_msleep(400);
  scan(ZPLC_COMM_FB_MQTT_PUBLISH, pub);
  zassert_equal(publishes, n, "nothing was sent");
  zassert_equal(DONE(pub), 0U, "no late result");
}

ZTEST(mqtt_broker_double, test_e_a_lost_session_is_an_error_and_a_publish_is_refused) {
  session_up();
  con[0] = 1U;
  bmode = B_NO_CONNACK; /* the reconnection finds a broker that does not answer */
  drop_now = true;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, ERR(con) == 1U || BUSY(con) == 1U, 5000), "session leaves up");
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, ERR(con) == 1U && DONE(con) == 0U, 15000), "no CONNACK is an error, not success");
  zassert_not_equal(status_of(con), ZPLC_COMM_OK, "with a status code");
  set_text(ZPLC_COMM_FB_MQTT_PUBLISH, pub, ZPLC_COMM_MQTT_PUBLISH_TOPIC_OFFSET, "plant/a");
  pub[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_PUBLISH, pub, ERR(pub) == 1U, 2000), "a publish with no session fails");
  zassert_equal(status_of(pub), ZPLC_COMM_NOT_CONNECTED, "not connected");
}

ZTEST(mqtt_broker_double, test_f_a_refused_connection_is_an_error_and_the_client_recovers) {
  con[0] = 1U;
  bmode = B_REFUSE;
  zplc_mqtt_request_backoff_reset();
  drop_now = true;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, ERR(con) == 1U && DONE(con) == 0U, 30000), "refused is an error");
  bmode = B_GOOD;
  zplc_mqtt_request_backoff_reset();
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, DONE(con) == 1U, 40000), "the session comes back");
}

/* ---- the cloud blocks that ride on the MQTT client: each needs the profile of its service ---- */
static uint8_t c2d[ZPLC_COMM_AZURE_C2D_RECV_SIZE];
static uint8_t eg[ZPLC_COMM_AZURE_EG_PUB_SIZE];
static uint8_t spb[ZPLC_COMM_SPB_REBIRTH_SIZE];

/* Reconfigure the client for `profile` and make it reconnect to the broker in its good mode. */
static void reconnect_as(zplc_mqtt_profile_t profile, zplc_mqtt_protocol_t protocol) {
  const int before_connects = connects;

  bmode = B_GOOD;
  zplc_config_set_mqtt_profile(profile);
  zplc_config_set_mqtt_protocol(protocol);
  zplc_mqtt_request_backoff_reset();
  drop_now = true;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, connects > before_connects && zplc_mqtt_fb_session(NULL) == ZPLC_MQTT_FB_UP, 30000),
               "the client reconnects with the new profile");
}

ZTEST(mqtt_broker_double, test_g_a_cloud_to_device_message_arrives_and_other_profiles_say_unavailable) {
  memset(c2d, 0, sizeof(c2d));
  reconnect_as(ZPLC_MQTT_PROFILE_GENERIC_BROKER, ZPLC_MQTT_PROTOCOL_3_1_1);
  c2d[0] = 1U;
  scan(ZPLC_COMM_FB_AZURE_C2D_RECV, c2d);
  zassert_equal(ERR(c2d), 1U, "a profile with no cloud-to-device channel is an error");
  zassert_equal(status_of(c2d), ZPLC_COMM_UNAVAILABLE, "unavailable");
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_AZURE_C2D_RECV, c2d, sizeof(c2d)), "reset");

  zplc_config_set_azure_c2d_enabled(true);
  reconnect_as(ZPLC_MQTT_PROFILE_AZURE_IOT_HUB, ZPLC_MQTT_PROTOCOL_3_1_1);
  c2d[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_AZURE_C2D_RECV, c2d, DONE(c2d) == 1U, 5000), "the channel is up");
  strcpy(inject_topic, "devices/dev1/messages/devicebound/%24.to=%2Fdevices%2Fdev1");
  strcpy(inject_payload, "start-lot-7");
  inject_pending = 1;
  zassert_true(WAIT(ZPLC_COMM_FB_AZURE_C2D_RECV, c2d, c2d[ZPLC_COMM_AZURE_C2D_RECV_VALID_OFFSET] == 1U, 5000), "the message is valid");
  zassert_equal(c2d[ZPLC_COMM_AZURE_C2D_RECV_PAYLOAD_OFFSET + ZPLC_FB_STR_DATA], 's', "its text");
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_AZURE_C2D_RECV, c2d, sizeof(c2d)), "reset releases the subscription");
  zassert_equal(c2d[ZPLC_COMM_AZURE_C2D_RECV_VALID_OFFSET], 0U, "and clears the message");
}

ZTEST(mqtt_broker_double, test_h_an_event_grid_publish_is_one_message_and_a_wrong_profile_is_unavailable) {
  int n;

  memset(eg, 0, sizeof(eg));
  reconnect_as(ZPLC_MQTT_PROFILE_GENERIC_BROKER, ZPLC_MQTT_PROTOCOL_3_1_1);
  set_text(ZPLC_COMM_FB_AZURE_EG_PUB, eg, ZPLC_COMM_AZURE_EG_PUB_TOPIC_OFFSET, "eg/topic");
  set_text(ZPLC_COMM_FB_AZURE_EG_PUB, eg, ZPLC_COMM_AZURE_EG_PUB_EVENT_TYPE_OFFSET, "plant.lot.done");
  set_text(ZPLC_COMM_FB_AZURE_EG_PUB, eg, ZPLC_COMM_AZURE_EG_PUB_PAYLOAD_OFFSET, "{\"n\":1}");
  eg[0] = 1U;
  scan(ZPLC_COMM_FB_AZURE_EG_PUB, eg);
  zassert_equal(ERR(eg), 1U, "wrong profile is an error");
  zassert_equal(status_of(eg), ZPLC_COMM_UNAVAILABLE, "unavailable");
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_AZURE_EG_PUB, eg, sizeof(eg)), "reset");

  zplc_config_set_azure_event_grid_source("/plant/a");
  reconnect_as(ZPLC_MQTT_PROFILE_AZURE_EVENT_GRID, ZPLC_MQTT_PROTOCOL_5_0);
  n = publishes;
  /* reset while busy: the request the client has not taken is let go of */
  k_sched_lock();
  eg[0] = 1U;
  scan(ZPLC_COMM_FB_AZURE_EG_PUB, eg);
  zassert_equal(BUSY(eg), 1U, "busy");
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_AZURE_EG_PUB, eg, sizeof(eg)), "reset");
  k_sched_unlock();
  k_msleep(300);
  zassert_equal(publishes, n, "nothing sent after the reset");
  /* success: one message */
  memset(eg + 1, 0, 7);
  eg[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_AZURE_EG_PUB, eg, DONE(eg) == 1U, 5000), "done");
  k_msleep(300);
  zassert_equal(publishes, n + 1, "one message per request");
  zassert_str_equal(last_topic, "eg/topic", "topic");
  zassert_not_null(strstr(last_payload, "plant.lot.done"), "the event type is in the cloud event");
  /* error: the session is down */
  bmode = B_NO_CONNACK;
  drop_now = true;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, zplc_mqtt_fb_session(NULL) != ZPLC_MQTT_FB_UP, 5000), "down");
  eg[0] = 0U;
  scan(ZPLC_COMM_FB_AZURE_EG_PUB, eg);
  eg[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_AZURE_EG_PUB, eg, ERR(eg) == 1U, 2000), "no session is an error");
  zassert_equal(status_of(eg), ZPLC_COMM_NOT_CONNECTED, "not connected");
}

ZTEST(mqtt_broker_double, test_i_a_rebirth_publishes_the_birth_certificate_once) {
  int n;

  memset(spb, 0, sizeof(spb));
  reconnect_as(ZPLC_MQTT_PROFILE_GENERIC_BROKER, ZPLC_MQTT_PROTOCOL_3_1_1);
  spb[0] = 1U;
  scan(ZPLC_COMM_FB_SPB_REBIRTH, spb);
  zassert_equal(ERR(spb), 1U, "no Sparkplug profile is an error");
  zassert_equal(status_of(spb), ZPLC_COMM_UNAVAILABLE, "unavailable");
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_SPB_REBIRTH, spb, sizeof(spb)), "reset");

  zplc_config_set_mqtt_group_id("G");
  reconnect_as(ZPLC_MQTT_PROFILE_SPARKPLUG_B, ZPLC_MQTT_PROTOCOL_3_1_1);
  k_msleep(300);
  n = publishes;
  k_sched_lock();
  spb[0] = 1U;
  scan(ZPLC_COMM_FB_SPB_REBIRTH, spb);
  zassert_ok(zplc_comm_fb_reset(ZPLC_COMM_FB_SPB_REBIRTH, spb, sizeof(spb)), "reset while busy");
  k_sched_unlock();
  k_msleep(300);
  zassert_equal(publishes, n, "a reset request sends nothing");
  spb[0] = 0U;
  scan(ZPLC_COMM_FB_SPB_REBIRTH, spb);
  spb[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_SPB_REBIRTH, spb, DONE(spb) == 1U, 5000), "done");
  k_msleep(300);
  zassert_equal(publishes, n + 1, "one NBIRTH per request");
  zassert_str_equal(last_topic, "spBv1.0/G/NBIRTH/dev1", "the birth topic");
  bmode = B_NO_CONNACK;
  drop_now = true;
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, zplc_mqtt_fb_session(NULL) != ZPLC_MQTT_FB_UP, 5000), "down");
  spb[0] = 0U;
  scan(ZPLC_COMM_FB_SPB_REBIRTH, spb);
  spb[0] = 1U;
  zassert_true(WAIT(ZPLC_COMM_FB_SPB_REBIRTH, spb, ERR(spb) == 1U, 2000), "no session is an error");
  zassert_equal(status_of(spb), ZPLC_COMM_NOT_CONNECTED, "not connected");
}

/* ---- commands of QoS 1 and 2 for a variable (COM-006, RT-010) ---- */
#define SETPOINT (ZPLC_MEM_WORK_BASE + 0x40U)

static void put_le(uint8_t *data, uint32_t value, size_t bytes) {
  for (size_t i = 0U; i < bytes; i++) {
    data[i] = (uint8_t)(value >> (8U * i));
  }
}

static uint32_t crc32_of(uint32_t crc, const uint8_t *data, size_t length) {
  for (size_t i = 0U; i < length; i++) {
    crc ^= data[i];
    for (int bit = 0; bit < 8; bit++) {
      crc = (crc & 1U) != 0U ? (crc >> 1) ^ 0xEDB88320U : crc >> 1;
    }
  }
  return crc;
}

/* A program with one INT variable marked {subscribe}. */
static void load_setpoint(void) {
  static uint8_t file[128];
  static uint8_t workspace[ZPLC_LOADER_VERIFY_WORKSPACE_SIZE];
  const size_t code = ZPLC_FILE_HEADER_SIZE + 2U * ZPLC_SEGMENT_ENTRY_SIZE;
  const size_t total = code + 1U + ZPLC_TAG_ENTRY_SIZE;

  memset(file, 0, sizeof(file));
  memcpy(file, "ZPLC", 4U);
  put_le(file + 4U, ZPLC_VERSION_MAJOR, 2U);
  put_le(file + 6U, ZPLC_VERSION_MINOR, 2U);
  put_le(file + 16U, 1U, 4U);
  put_le(file + 20U, ZPLC_TAG_ENTRY_SIZE, 4U);
  put_le(file + 26U, 2U, 2U);
  put_le(file + 28U, ZPLC_DRAFT_COUNTER, 4U);
  put_le(file + 32U, ZPLC_SEG_CODE, 2U);
  put_le(file + 36U, 1U, 4U);
  put_le(file + 40U, ZPLC_SEG_TAGS, 2U);
  put_le(file + 44U, ZPLC_TAG_ENTRY_SIZE, 4U);
  file[code] = OP_HALT;
  put_le(file + code + 1U, SETPOINT, 2U);
  file[code + 3U] = ZPLC_TYPE_INT;
  file[code + 4U] = ZPLC_TAG_SUBSCRIBE;
  put_le(file + 12U, crc32_of(crc32_of(0xFFFFFFFFU, file, 12U), file + 16U, total - 16U) ^ 0xFFFFFFFFU, 4U);
  zassert_equal(zplc_core_load(file, total, workspace, sizeof(workspace)), ZPLC_LOADER_OK, "the program loads");
}

static int setpoint(void) {
  const uint8_t *live = zplc_mem_get_region(ZPLC_MEM_WORK_BASE) + (SETPOINT - ZPLC_MEM_WORK_BASE);

  return live[0] | (live[1] << 8);
}

/* Gives the broker a command to send (or `inject_count` of them), and says whether the whole exchange for each ends. */
static bool command(uint8_t qos, const char *payload) {
  const int64_t end = k_uptime_get() + 3000;
  const int before_confirmed = confirmed;

  strcpy(inject_payload, payload);
  inject_qos = qos;
  inject_pending = 1;
  while (confirmed < before_confirmed + inject_count && k_uptime_get() < end) {
    k_msleep(10);
  }
  return confirmed == before_confirmed + inject_count;
}

/* How many writes of commands reached the memory. */
static uint32_t writes(void) {
  zplc_exchange_stats_t stats;

  zplc_exchange_get_stats(&stats);
  return stats.immediate;
}

static int image_that_is_busy(void) { return -1; }

static void commands_keep_arriving(zplc_mqtt_protocol_t protocol) {
  const zplc_exchange_hooks_t busy = {.lock_image = image_that_is_busy};
  uint32_t before_writes;
  int before_subscribes;
  int arrived = 0;
  int ended = 0;

  load_setpoint();
  zplc_config_set_mqtt_subscribe_qos(ZPLC_MQTT_QOS2);
  before_subscribes = subscribes;
  reconnect_as(ZPLC_MQTT_PROFILE_GENERIC_BROKER, protocol);
  zassert_true(WAIT(ZPLC_COMM_FB_MQTT_CONNECT, con, subscribes > before_subscribes, 5000), "the variable is subscribed");
  zassert_not_null(strstr(last_filter, "/cmd/"), "to its command topic");
  zassert_equal(last_filter_qos, 2U, "with QoS 2");
  strcpy(inject_topic, last_filter);
  out_of_order = 0;

  /* More messages than the broker lets go unconfirmed, so every identifier is used again. */
  for (int value = 1; value <= 3 * (int)IN_FLIGHT; value++) {
    char text[8];

    (void)snprintf(text, sizeof(text), "%d", value);
    ended += command(2U, text) ? 1 : 0;
    arrived += setpoint() == value ? 1 : 0;
  }
  zexpect_equal(arrived, 3 * (int)IN_FLIGHT, "every command of QoS 2 reaches the variable, not %d", arrived);
  zexpect_equal(ended, 3 * (int)IN_FLIGHT, "and its exchange with the broker ends, not %d times", ended);
  ended = command(1U, "100") ? 1 : 0;
  zexpect_equal(setpoint(), 100, "a command of QoS 1 reaches it too, and it does not stay at %d", setpoint());
  zassert_equal(ended, 1, "and is confirmed");

  /* The confirmation is for the message, not for the write: neither of these may hold a place at the broker. */
  zassert_true(command(2U, "not a number"), "a payload that is not a value ends its exchange");
  zassert_ok(zplc_exchange_init(&busy), "writes are refused");
  zassert_true(command(2U, "101"), "a write that is refused ends its exchange");
  zassert_ok(zplc_exchange_init(NULL), "writes are taken again");
  zassert_equal(setpoint(), 100, "neither wrote the variable");
  zassert_true(command(2U, "102"), "the next one ends too");
  zassert_equal(setpoint(), 102, "and is written");

  /* The same message again before its PUBREL: it is written again, as the guide says, and it is one exchange. */
  before_writes = writes();
  inject_repeat = true;
  zassert_true(command(2U, "103"), "a message that is sent again ends its one exchange");
  inject_repeat = false;
  zassert_equal(receipts_to_hold, 0, "each copy was answered with a PUBREC");
  zassert_equal(setpoint(), 103, "it is written");
  zassert_equal(writes() - before_writes, 2U, "once for each copy");

  /* A PUBREL for a message that is not known here (the controller has restarted): it is answered all the same, or the
   * broker would keep that message for ever. */
  stray_ended = 0;
  before_writes = writes();
  inject_release = STRAY_ID;
  for (int i = 0; i < 300 && stray_ended == 0; i++) {
    k_msleep(10);
  }
  zassert_equal(stray_ended, 1, "a PUBREL of an unknown message gets its PUBCOMP");
  zassert_equal(writes(), before_writes, "and writes nothing");

  /* Several messages that arrive in one segment. */
  before_writes = writes();
  inject_count = IN_FLIGHT;
  zassert_true(command(2U, "201"), "each of the messages of one segment ends its exchange");
  inject_count = 1U;
  zassert_equal(setpoint(), 200 + (int)IN_FLIGHT, "the last one is what the variable has");
  zassert_equal(writes() - before_writes, IN_FLIGHT, "and all of them were written");

  zassert_equal(out_of_order, 0, "every step came in its order");
  inject_qos = 0U;
}

ZTEST(mqtt_broker_double, test_j_commands_of_qos_2_keep_arriving_on_3_1_1) { commands_keep_arriving(ZPLC_MQTT_PROTOCOL_3_1_1); }

ZTEST(mqtt_broker_double, test_k_commands_of_qos_2_keep_arriving_on_5_0) { commands_keep_arriving(ZPLC_MQTT_PROTOCOL_5_0); }

/* Who switches MQTT off, or resets the settings, wants no more data out and no more commands in: not after the next restart, now. */
static void off_ends_the_session(zplc_mqtt_protocol_t protocol) {
  int before_closings, before_goodbyes, before_connects;

  zplc_config_set_mqtt_lwt_enabled(true);
  zplc_config_set_mqtt_group_id("G");
  reconnect_as(ZPLC_MQTT_PROFILE_SPARKPLUG_B, protocol);
  k_msleep(300);
  before_closings = closings;
  before_goodbyes = goodbyes;
  before_connects = connects;
  zplc_config_set_mqtt_enabled(false);
  k_msleep(1000);
  zexpect_equal(closings - before_closings, 1, "the broker sees the session end");
  zexpect_equal(goodbyes, before_goodbyes, "with no DISCONNECT, so it tells the plant with the last will");
  zexpect_false(zplc_mqtt_is_connected(), "and the board does not say that it is connected");
  k_msleep(2000);
  zexpect_equal(connects, before_connects, "it does not connect again by itself");

  zplc_config_set_mqtt_lwt_enabled(false);
  zplc_config_set_mqtt_profile(ZPLC_MQTT_PROFILE_GENERIC_BROKER);
  zplc_config_set_mqtt_enabled(true);
  session_up();
  zassert_equal(connects - before_connects, 1, "it connects again when MQTT is switched on");
}

ZTEST(mqtt_broker_double, test_l_mqtt_switched_off_ends_its_session_on_3_1_1) { off_ends_the_session(ZPLC_MQTT_PROTOCOL_3_1_1); }

ZTEST(mqtt_broker_double, test_m_mqtt_switched_off_ends_its_session_on_5_0) { off_ends_the_session(ZPLC_MQTT_PROTOCOL_5_0); }

ZTEST(mqtt_broker_double, test_n_mqtt_switched_off_while_it_connects_publishes_nothing) {
  const int before_connects = connects;
  int before_publishes, before_subscribes;

  zplc_config_set_mqtt_profile(ZPLC_MQTT_PROFILE_SPARKPLUG_B);
  bmode = B_LATE;
  drop_now = true;
  zplc_mqtt_request_backoff_reset();
  for (int i = 0; i < 1000 && connects == before_connects; i++) {
    k_msleep(5);
  }
  zassert_equal(connects - before_connects, 1, "it is connecting");
  before_publishes = publishes;
  before_subscribes = subscribes;
  zplc_config_set_mqtt_enabled(false);
  k_msleep(3000);
  zexpect_equal(publishes, before_publishes, "no birth is published");
  zexpect_equal(subscribes, before_subscribes, "nothing is subscribed");
  zexpect_false(zplc_mqtt_is_connected());

  zplc_config_set_mqtt_profile(ZPLC_MQTT_PROFILE_GENERIC_BROKER);
  zplc_config_set_mqtt_enabled(true);
  session_up();
}

ZTEST(mqtt_broker_double, test_o_no_command_is_written_after_mqtt_is_switched_off) {
  uint32_t before_writes;

  load_setpoint();
  reconnect_as(ZPLC_MQTT_PROFILE_GENERIC_BROKER, ZPLC_MQTT_PROTOCOL_3_1_1);
  k_msleep(300);
  strcpy(inject_topic, last_filter);
  strcpy(inject_payload, "300");
  inject_qos = 0U;
  for (int i = 0; i < 12; i++) { /* at another moment of the wait of the client each time */
    session_up();
    k_msleep(150 + 9 * i);
    before_writes = writes();
    zplc_config_set_mqtt_enabled(false);
    inject_pending = 1;
    k_msleep(300);
    inject_pending = 0;
    zexpect_equal(writes(), before_writes, "time %d: a command that is sent after it", i);
    zplc_config_set_mqtt_enabled(true);
  }

  /* A command whose payload stopped half way, and whose rest arrives when MQTT is off. */
  session_up();
  k_msleep(150);
  before_writes = writes();
  half = HALF_FIRST;
  k_msleep(300);
  zplc_config_set_mqtt_enabled(false);
  k_msleep(300);
  half = HALF_REST;
  k_msleep(500);
  zexpect_equal(writes(), before_writes, "a command that was half way");
  zexpect_false(zplc_mqtt_is_connected());
  zplc_config_set_mqtt_enabled(true);
  session_up();
}

ZTEST_SUITE(mqtt_broker_double, NULL, setup, before, NULL, NULL);
