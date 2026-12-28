#!/usr/bin/env python3
"""네이버 로봇(Yeti)이 운영에서 실제로 무엇을 받아 갔나 — 개선 전후를 같은 자로 잰다 (2026-12-28).

  python3 scripts/seo-naver-report.py                 # 남아 있는 접속 기록 전부(약 15일)
  python3 scripts/seo-naver-report.py --since 2027-01-05

읽기만 한다(운영 서버 접속 기록 · 사이트맵). 기준·판정선은 docs/seo/naver-2026-12-28/01-NAVER-PLAN.md.

★ 이름만 Yeti 인 요청을 세지 않는다 — 우리 개발서버가 Yeti 이름으로 시험한 요청이 섞여
  «네이버가 비교 페이지를 받아 갔다» 고 잘못 적은 적이 있다(2026-12-28). 역조회가 *.naver.com 이고
  그 이름을 다시 조회했을 때 같은 IP 일 때만 진짜로 본다.
"""
import argparse, collections, datetime, re, socket, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HOST = 'irene@87.106.78.146'
REMOTE = r"""cd /var/log/nginx && { zcat -f access.log*; } | grep -a -i yeti; echo '@@SITEMAP'; cat /opt/planq/frontend-build/sitemap.xml"""
LINE = re.compile(r'^(\S+) \S+ \S+ \[(\d+/\w+/\d+)[^\]]*\] "(\S+) (\S+)[^"]*" (\d+) \S+ "[^"]*" "([^"]*)"')
ASSET = re.compile(r'\.(js|css|png|jpe?g|svg|webp|ico|json|woff2?|map|mp4)$')


def is_naver(ip):
    try:
        name = socket.gethostbyaddr(ip)[0]
        return name.endswith('.naver.com') and ip in socket.gethostbyname_ex(name)[2]
    except OSError:
        return False


def kind(path):
    p = path.split('?')[0]
    if p in ('/robots.txt', '/sitemap.xml', '/sitemap-ko.xml', '/rss.xml'):
        return p
    if p.startswith('/api/'):
        return 'api'
    return 'asset' if ASSET.search(p) else 'page'


def group(path):
    if path.startswith('/en/'):
        return '영어'
    if path.startswith('/insights/update-'):
        return '업데이트 소식'
    if path.startswith('/guide/'):
        return '도움말'
    if path.startswith('/insights/'):
        return '인사이트 글'
    if path.startswith('/compare/'):
        return '비교'
    return '홈' if path == '/' else '제품·서비스'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--since', help='YYYY-MM-DD 부터(서버 시각 UTC)')
    since = ap.parse_args().since
    since = datetime.date.fromisoformat(since) if since else None

    r = subprocess.run(['ssh', '-o', 'ConnectTimeout=15', HOST, REMOTE], capture_output=True, timeout=120)
    log, sep, sitemap = r.stdout.decode('utf8', 'replace').partition('@@SITEMAP')
    if not sep or '<urlset' not in sitemap:
        sys.exit('운영 기록을 읽지 못했다: ' + r.stderr.decode('utf8', 'replace')[:300])

    rows = []
    for l in log.splitlines():
        m = LINE.match(l)
        if m:
            d = datetime.datetime.strptime(m[2], '%d/%b/%Y').date()
            if not since or d >= since:
                rows.append((m[1], d, m[4], m[5]))
    ips = sorted({x[0] for x in rows})
    with ThreadPoolExecutor(20) as ex:
        real = {ip for ip, ok in zip(ips, ex.map(is_naver, ips)) if ok}
    fake = collections.Counter(x[0] for x in rows if x[0] not in real)
    rows = [x for x in rows if x[0] in real]
    if not rows:
        sys.exit(f'진짜 Yeti 요청 0건 (이름만 Yeti: {dict(fake)})')

    public = collections.defaultdict(set)
    for u in re.findall(r'<loc>https://planq\.kr([^<]*)</loc>', sitemap):
        public[group(u)].add(u)
    kinds = collections.Counter(kind(x[2]) for x in rows)
    seen = collections.defaultdict(set)
    for _, _, path, status in rows:
        p = path.split('?')[0]
        if kind(path) == 'page' and status in ('200', '304'):
            seen[group(p)].add(p)

    print(f'기간 {min(x[1] for x in rows)} ~ {max(x[1] for x in rows)} · 진짜 Yeti {len(rows)}건 · IP {len(real)}개')
    print(f'제외(이름만 Yeti · 역조회 실패): {dict(fake) or 0}')
    print('응답', dict(collections.Counter(x[3] for x in rows)))
    print('종류', dict(kinds))
    print('\n묶음            다녀간 주소 / 사이트맵 주소')
    for g in ('홈', '제품·서비스', '비교', '인사이트 글', '도움말', '업데이트 소식', '영어'):
        print(f'  {g}: {len(seen[g] & public[g])} / {len(public[g])}')
    ko = [g for g in public if g != '영어']
    print(f'  한국어 합: {sum(len(seen[g] & public[g]) for g in ko)} / {sum(len(public[g]) for g in ko)}')
    print('\n다녀간 주소')
    for p, n in sorted(collections.Counter(x[2].split('?')[0] for x in rows if kind(x[2]) == 'page').items()):
        print(f'  {n:3} {p}')
    blocked = collections.Counter((x[2].split('?')[0], x[3]) for x in rows if x[3][0] in '45' and kind(x[2]) != 'api')
    print('\n막힌 요청(4xx·5xx, 로그인 확인 제외):', dict(blocked) or 0)


main()
