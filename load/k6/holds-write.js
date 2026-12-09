import http from 'k6/http';
import { check, fail } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const TIER_ID =
  __ENV.TIER_ID || fail('TIER_ID is required (printed by pnpm seed:load)');
const USERS = Number(__ENV.USERS || 200);
const PASSWORD = 'load-test-password-1';

const ORIGIN = BASE_URL;

const outcomes = {
  created: new Counter('holds_created'),
  soldOut: new Counter('holds_sold_out'),
  userLimit: new Counter('holds_user_limit'),
  unexpected: new Counter('holds_unexpected'),
};

export const options = {
  scenarios: {
    holds: {
      executor: 'shared-iterations',
      vus: Number(__ENV.VUS || 50),
      iterations: Number(__ENV.ITERATIONS || 2000),
      maxDuration: '5m',
    },
  },
  thresholds: {
    'http_req_duration{name:POST /reservations}': [],
    'http_req_duration{name:POST /reservations,status:201}': [],
    'http_req_duration{name:POST /reservations,status:409}': [],
    'http_req_failed{name:POST /reservations}': [],
  },
};
http.setResponseCallback(http.expectedStatuses(200, 201, 409));

export function setup() {
  const requests = Array.from({ length: USERS }, (_, i) => ({
    method: 'POST',
    url: `${BASE_URL}/auth/sign-in`,
    body: JSON.stringify({
      email: `load-user-${String(i + 1).padStart(3, '0')}@example.com`,
      password: PASSWORD,
    }),
    params: {
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      tags: { name: 'setup sign-in' },
    },
  }));
  const responses = http.batch(requests);

  // why: the session cookie is Secure, so k6 would not resend it over plain HTTP.
  const cookies = responses.map((res, i) => {
    if (res.status !== 200) {
      fail(`sign-in of load user ${i + 1} failed: ${res.status} ${res.body}`);
    }
    const header = res.headers['Set-Cookie'];
    return header.split(';')[0];
  });
  return { cookies };
}

export default function ({ cookies }) {
  const cookie = cookies[Math.floor(Math.random() * cookies.length)];

  const res = http.post(
    `${BASE_URL}/reservations`,
    JSON.stringify({ ticketTierId: TIER_ID, quantity: 1 }),
    {
      headers: {
        'Content-Type': 'application/json',
        Origin: ORIGIN,
        Cookie: cookie,
        'Idempotency-Key': crypto.randomUUID(),
      },
      jar: new http.CookieJar(),
      tags: { name: 'POST /reservations' },
    },
  );

  const code = res.status === 409 ? res.json('code') : null;
  if (res.status === 201) outcomes.created.add(1);
  else if (code === 'SOLD_OUT') outcomes.soldOut.add(1);
  else if (code === 'USER_EVENT_LIMIT_EXCEEDED') outcomes.userLimit.add(1);
  else outcomes.unexpected.add(1);

  check(res, {
    'created or an expected 409': (r) => r.status === 201 || r.status === 409,
  });
}
