# 방글라데시에서 planq.kr 접속 안 됨 — 원인 조사 (2026-12-12 · 방 73697d75 · [Opus])

## 결론
**우리 코드·설정 문제가 아니라, 서버를 빌린 IONOS(독일 베를린 데이터센터 `de-ber-ionos-cloud-txl`) 와 방글라데시 통신망 사이가 끊겨 있다.**
양쪽 방향 모두 끊겨 있다 — 방글라데시 → 우리 서버, 우리 서버 → 방글라데시.

## 증거 (2026-12-12 10:25~10:40 UTC 실측 · Globalping 공개 측정소)
| 측정 | 결과 |
|---|---|
| 방글라데시 5개 통신사(Flarezen AS147181 · Zorn AS17644 · Optimus AS141988 · Dot Internet AS134732 · Quantum AS149035) → `https://planq.kr` | **5/5 TCP 연결 시간 초과(15초)** |
| 같은 방글라데시 측정소 → `dev.planq.kr`(다른 IONOS 서버) | 4/4 시간 초과 — 운영만의 문제가 아님 |
| 같은 방글라데시 측정소 → DNS(planq.kr) | 5/5 정상 `87.106.78.146` — 주소 찾기는 됨 |
| 같은 방글라데시 측정소 → `www.ionos.com` | 정상 200 — 그 측정소 인터넷은 멀쩡 |
| 인도·파키스탄·네팔·스리랑카·태국·일본·싱가포르·미국·독일 → planq.kr | 정상 200 |
| 베트남 2/2 · 인도네시아 2/2 · 말레이시아 1/2 | 시간 초과 — 방글라데시만이 아닐 수 있음 |
| 방글라데시 → 서버 경로 추적(TCP 443) | IONOS 베를린 라우터(`rc-a/rc-b.rs.ber.de.net.ionos.com`)까지 도착 → **마지막 한 칸(우리 서버)에서 100% 사라짐** |
| **우리 서버(IONOS) → 방글라데시 DNS 서버 6곳**(BTCL·BDCOM·Dhakacom·Link3·Hostever) | **전부 응답 없음** |
| 독일 Hetzner·미국·인도 → 같은 방글라데시 DNS 서버 | 전부 정상 응답 |

## 우리 쪽에서 아닌 것을 확인한 것
- 코드에 나라 차단 없음(`geoip`·`country` 차단 검색 0건)
- DNS 정상(구글·클라우드플레어·쿼드9 · 방글라데시 현지 모두 같은 주소) · IPv6 주소 없음(꼬일 것 없음)
- 인증서 정상(Let's Encrypt · 2027-01-27 까지)
- dev 서버 라우팅표에 막힌 경로 없음 · fail2ban 은 SSH 만 봄
- 우리 서버에서 **나가는** 연결도 방글라데시로만 안 됨 → 들어오는 것만 막는 방화벽(ufw 등)으로는 설명이 안 됨

## 확인 못 함
- 운영 서버 방화벽 규칙(접속 권한 없음) · dev ufw 실제 규칙(sudo 필요) — 단 위 «나가는 연결도 막힘» 때문에 원인일 가능성 낮음
- 언제부터인지(운영 방문 기록 미조회)

## IONOS 문의 글 (그대로 붙여 넣기)
Subject: Routing/filtering problem between your Berlin cloud (de-ber-ionos-cloud-txl) and Bangladesh networks

Hello,

Our servers 87.106.78.146 and 87.106.11.184 (network de-ber-ionos-cloud-txl) cannot exchange traffic with Bangladeshi networks, in both directions.

1. Inbound: TCP 443 from Bangladesh times out. Tested 2026-12-12 10:25 UTC from AS147181, AS17644, AS141988, AS134732, AS149035. Traceroutes reach your routers (lo-0.rc-b.rs.ber.de.net.ionos.com / lo-0-0.rc-a.rs.ber.de.net.ionos.com) and stop at the last hop. The same probes reach other sites normally, and probes in India, Pakistan, Japan, the US and Germany reach our servers normally.
2. Outbound: from 87.106.11.184 we cannot reach any Bangladeshi host, e.g. DNS servers 123.49.12.148 (BTCL), 210.4.77.180 (BDCOM), 202.4.96.2 (Dhakacom). They answer normally from Hetzner, US and Indian networks.
3. Probes in Vietnam and Indonesia show the same timeouts.

There is no firewall rule on our side that blocks these ranges. Could you check whether a DDoS filter, blocklist or routing issue in your network is dropping traffic to/from these prefixes, and remove it?

Thank you.

## 다음 수
1. IONOS 고객센터에 위 글로 문의(Irene — 외부 화면) → 풀리면 방글라데시 측정소로 다시 재서 확인.
2. IONOS 가 못 풀면: 앞단 중계(Cloudflare 등)를 두면 방글라데시 사용자는 중계소에 붙고 중계소가 유럽에서 우리 서버로 간다 — 이름 서버 이전·인증서·실시간 연결 영향이 있는 큰 변경이라 그때 Fable 권고를 받아 정한다.
