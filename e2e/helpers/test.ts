import { test as base, expect } from '@playwright/test';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * 외부 서버로 나가는 요청을 막은 test.
 *
 * 앱은 시작할 때 Kakao 지도 SDK를 script 태그로 받는다. 막지 않으면 Kakao 응답이
 * 늦을 때 load 이벤트도 늦어져 page.goto가 시간 초과로 실패한다. SDK를 받지 못하면
 * 앱은 지도 없이 동작하며, 테스트는 지도 자체를 확인하지 않는다.
 */
export const test = base.extend({
  context: async ({ context }, provide) => {
    await context.route(
      (url) => url.protocol.startsWith('http') && !LOCAL_HOSTS.has(url.hostname),
      (route) => route.abort()
    );
    await provide(context);
  },
});

export { expect };
