// 플랫폼(=PlanQ 운영자) 설정 — platform_admin 만 접근.
// 메일 푸터·법적 표기·지원 메일 등 .env PLATFORM_*/EMAIL_LOGO_URL 대체.
// AutoSaveField 패턴: 각 필드 입력 → debounce 후 PUT (부분 업데이트).
import React, { useEffect, useState, useCallback, useRef } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { dynamicPolicyNotices, livePolicyNotices } from '../../config/policyNotices';

interface PlatformSettings {
  id?: number;
  brand: string;
  tagline: string | null;
  website: string | null;
  support_email: string | null;
  legal_entity: string | null;
  email_logo_url: string | null;
  // 약관 버전
  terms_version: string;
  privacy_version: string;
  // 점검·공지
  maintenance_mode: boolean;
  maintenance_message: string | null;
  // 게스트 링크 킬스위치 (#259) — 끄면 발급된 링크까지 전부 즉시 404
  guest_links_enabled: boolean;
  announcement_text: string | null;
  announcement_text_en: string | null;
  announcement_dismissible: boolean;
  announcement_severity: 'info' | 'warn' | 'critical';
  // SEO / SNS (사이클 N+23)
  seo_title: string | null;
  seo_description: string | null;
  seo_keywords: string | null;
  og_image_url: string | null;
  app_ios_url: string | null;
  // Sign in with Apple (2026-09-21) — 개인키는 응답에 오지 않는다(설정 여부만)
  apple_services_id: string | null;
  apple_team_id: string | null;
  apple_key_id: string | null;
  apple_private_key_set?: boolean;
  app_android_url: string | null;
  // 데스크탑 앱 받기 주소(2026-11-07) — /app 화면이 이 컴퓨터 OS 에 맞는 버튼을 단다
  app_windows_url: string | null;
  app_mac_url: string | null;
  gtm_container_id: string | null;
}

const EMPTY: PlatformSettings = {
  brand: '', tagline: '', website: '', support_email: '', legal_entity: '', email_logo_url: '',
  terms_version: '1.0', privacy_version: '1.0',
  maintenance_mode: false, maintenance_message: '',
  guest_links_enabled: false,
  announcement_text: '', announcement_text_en: '', announcement_dismissible: true, announcement_severity: 'info',
  seo_title: '', seo_description: '', seo_keywords: '', og_image_url: '',
  app_ios_url: '', app_android_url: '', app_windows_url: '', app_mac_url: '', gtm_container_id: '',
  apple_services_id: '', apple_team_id: '', apple_key_id: '', apple_private_key_set: false,
};

const AdminPlatformSettingsPage = () => {
  const { t } = useTranslation('admin');
  const { t: tc } = useTranslation('common');
  const { user: me } = useAuth();
  const autoNotices = livePolicyNotices(new Date(), dynamicPolicyNotices(me?.platform));
  const [data, setData] = useState<PlatformSettings>(EMPTY);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await (await apiFetch('/api/admin/platform-settings')).json();
      if (r.success && r.data) {
        setData({
          id: r.data.id,
          brand: r.data.brand || '',
          tagline: r.data.tagline || '',
          website: r.data.website || '',
          support_email: r.data.support_email || '',
          legal_entity: r.data.legal_entity || '',
          email_logo_url: r.data.email_logo_url || '',
          terms_version: r.data.terms_version || '1.0',
          privacy_version: r.data.privacy_version || '1.0',
          maintenance_mode: !!r.data.maintenance_mode,
          maintenance_message: r.data.maintenance_message || '',
          // === true 로 못 박는다 — 서버의 fail-closed 판정(services/guest_link.js:41)과 같은 술어.
          //   `!!` 로 느슨하게 보면 화면과 서버가 갈릴 자리가 생긴다.
          guest_links_enabled: r.data.guest_links_enabled === true,
          announcement_text: r.data.announcement_text || '',
          announcement_text_en: r.data.announcement_text_en || '',
          announcement_dismissible: r.data.announcement_dismissible !== false,
          announcement_severity: r.data.announcement_severity || 'info',
          seo_title: r.data.seo_title || '',
          seo_description: r.data.seo_description || '',
          seo_keywords: r.data.seo_keywords || '',
          og_image_url: r.data.og_image_url || '',
          app_ios_url: r.data.app_ios_url || '',
          app_android_url: r.data.app_android_url || '',
          app_windows_url: r.data.app_windows_url || '',
          app_mac_url: r.data.app_mac_url || '',
          gtm_container_id: r.data.gtm_container_id || '',
          apple_services_id: r.data.apple_services_id || '',
          apple_team_id: r.data.apple_team_id || '',
          apple_key_id: r.data.apple_key_id || '',
          apple_private_key_set: !!r.data.apple_private_key_set,
        });
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (patch: Partial<PlatformSettings> & { apple_private_key?: string }) => {
    const r = await (await apiFetch('/api/admin/platform-settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })).json();
    if (r.success && r.data) {
      // ★ 보낸 칸(+ 서버가 파생하는 `*_set`)만 되받는다 (2026-09-21 실측). 응답 전체를 덮으면
      //   저장이 오가는 사이 **다른 칸에 치던 글자가 서버의 옛 값으로 지워진다** — Apple 로그인 칸에서
      //   Services ID 저장이 도는 동안 입력한 Team ID·Key ID 가 빈칸으로 돌아갔다.
      const back: Record<string, unknown> = {};
      for (const k of Object.keys(r.data)) {
        if (k in patch || k.endsWith('_set')) back[k] = r.data[k];
      }
      setData((prev) => ({ ...prev, ...back }));
    } else {
      throw new Error(r.message || 'save_failed');
    }
  };

  const set = <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => {
    setData((prev) => ({ ...prev, [key]: value }));
  };

  if (loading) {
    return (
      <PageShell title={t('platform.title', '플랫폼 설정')}>
        <Card><Skeleton /></Card>
      </PageShell>
    );
  }

  return (
    <PageShell title={t('platform.title', '플랫폼 설정')}>
      <Card>
        <Hint>
          {t('platform.hint', 'PlanQ 운영자(워프로랩) 정보입니다. 메일 푸터·법적 표기·지원 메일 등에 사용됩니다. 변경 시 자동 저장되며, 메일 발송에는 5분 캐시 후 반영됩니다.')}
        </Hint>

        <Field>
          <Label>{t('platform.brand', '브랜드명')} *</Label>
          <AutoSaveField type="input" onSave={async () => save({ brand: data.brand })}>
            <Input
              value={data.brand}
              onChange={(e) => set('brand', e.target.value)}
              placeholder="PlanQ"
              maxLength={100}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.tagline', '슬로건')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ tagline: data.tagline })}>
            <Input
              value={data.tagline || ''}
              onChange={(e) => set('tagline', e.target.value)}
              placeholder={t('platform.taglinePh', '일이 일이 되지 않게 플랜큐가 도와드립니다.') as string}
              maxLength={300}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.website', '웹사이트')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ website: data.website })}>
            <Input
              value={data.website || ''}
              onChange={(e) => set('website', e.target.value)}
              placeholder="https://planq.kr"
              maxLength={300}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.support_email', '지원 메일')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ support_email: data.support_email })}>
            <Input
              type="email"
              value={data.support_email || ''}
              onChange={(e) => set('support_email', e.target.value)}
              placeholder="help@planq.kr"
              maxLength={200}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.legal_entity', '법인명')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ legal_entity: data.legal_entity })}>
            <Input
              value={data.legal_entity || ''}
              onChange={(e) => set('legal_entity', e.target.value)}
              placeholder={t('platform.legalEntityPh', '워프로랩') as string}
              maxLength={100}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.email_logo_url', '메일 로고 URL')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ email_logo_url: data.email_logo_url })}>
            <Input
              value={data.email_logo_url || ''}
              onChange={(e) => set('email_logo_url', e.target.value)}
              placeholder={t('platform.email_logo_hint', '비우면 기본 로고 사용 (cid 인라인 첨부)') as string}
              maxLength={500}
            />
          </AutoSaveField>
        </Field>
      </Card>

      <Card>
        <SectionTitle>{t('platform.legalSection', '약관 버전')}</SectionTitle>
        <SectionHint>{t('platform.legalHint', '버전을 올리면 모든 사용자에게 재동의 모달이 노출됩니다.')}</SectionHint>
        <FieldRow>
          <Field>
            <Label>{t('platform.terms_version', '이용약관 버전')}</Label>
            <AutoSaveField type="input" onSave={async () => save({ terms_version: data.terms_version })}>
              <Input value={data.terms_version} onChange={(e) => set('terms_version', e.target.value)} placeholder="1.0" maxLength={20} />
            </AutoSaveField>
          </Field>
          <Field>
            <Label>{t('platform.privacy_version', '개인정보 처리방침 버전')}</Label>
            <AutoSaveField type="input" onSave={async () => save({ privacy_version: data.privacy_version })}>
              <Input value={data.privacy_version} onChange={(e) => set('privacy_version', e.target.value)} placeholder="1.0" maxLength={20} />
            </AutoSaveField>
          </Field>
        </FieldRow>
      </Card>

      <Card>
        <SectionTitle>{t('platform.maintenanceSection', '점검 모드')}</SectionTitle>
        <SectionHint>{t('platform.maintenanceHint', '켜면 platform_admin 외 모든 사용자에게 503 응답. 운영자는 계속 사용 가능합니다.')}</SectionHint>
        <Field>
          <ToggleRow>
            <AutoSaveField type="toggle" onSave={async () => save({ maintenance_mode: data.maintenance_mode })}>
              <Switch type="button" role="switch" aria-checked={data.maintenance_mode}
                data-testid="platform-toggle-maintenance_mode"
                $on={data.maintenance_mode} onClick={() => set('maintenance_mode', !data.maintenance_mode)}>
                <SwitchKnob $on={data.maintenance_mode} />
              </Switch>
            </AutoSaveField>
            <ToggleHint>{data.maintenance_mode ? t('platform.maintenanceOn', '점검 중') : t('platform.maintenanceOff', '정상 운영')}</ToggleHint>
          </ToggleRow>
        </Field>
        <Field>
          <Label>{t('platform.maintenance_message', '점검 메시지 (사용자에게 표시)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ maintenance_message: data.maintenance_message })}>
            <Input value={data.maintenance_message || ''} onChange={(e) => set('maintenance_message', e.target.value)}
              placeholder={t('platform.maintenance_messagePh', '예: 시스템 점검 중 (~22:00 종료 예정)') as string} maxLength={500} />
          </AutoSaveField>
        </Field>
      </Card>

      <Card>
        {/* 운영 #259 — 게스트 링크 킬스위치. 여태 SQL 로만 조작됐다. */}
        <SectionTitle id="guest-links">{t('platform.guestLinksSection', '게스트 링크')}</SectionTitle>
        <SectionHint>
          {t('platform.guestLinksHint', '고객이 로그인 없이 초대 링크로 대화방에 들어오는 기능입니다. 끄면 이미 발급된 링크까지 전부 즉시 닫힙니다. 다시 켜면 그대로 살아납니다.')}
        </SectionHint>
        <Field>
          <ToggleRow>
            <AutoSaveField type="toggle" onSave={async () => save({ guest_links_enabled: data.guest_links_enabled })}>
              <Switch type="button" role="switch" aria-checked={data.guest_links_enabled}
                aria-label={t('platform.guestLinksSection', '게스트 링크') as string}
                data-testid="platform-toggle-guest_links_enabled"
                $on={data.guest_links_enabled} onClick={() => set('guest_links_enabled', !data.guest_links_enabled)}>
                <SwitchKnob $on={data.guest_links_enabled} />
              </Switch>
            </AutoSaveField>
            <ToggleHint>
              {data.guest_links_enabled
                ? t('platform.guestLinksOn', '켜짐 — 고객이 링크로 들어올 수 있습니다')
                : t('platform.guestLinksOff', '꺼짐 — 모든 게스트 링크가 닫혀 있습니다')}
            </ToggleHint>
          </ToggleRow>
        </Field>
      </Card>

      <Card>
        {/* 운영 #289 — 대시보드 빠른 이동(#announcement)의 착지점. */}
        <SectionTitle id="announcement">{t('platform.announcementSection', '공지 배너')}</SectionTitle>
        <SectionHint>{t('platform.announcementHint', '입력하면 모든 사용자 화면 상단(본문 위)에 노출됩니다. 비우면 숨김.')}</SectionHint>
        <Field>
          <Label>{t('platform.announcement_text', '공지 내용')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ announcement_text: data.announcement_text })}>
            <Input value={data.announcement_text || ''} onChange={(e) => set('announcement_text', e.target.value)}
              placeholder={t('platform.announcement_textPh', '예: 5월 6일 22~23시 점검 예정') as string} maxLength={500} />
          </AutoSaveField>
          <Label>{t('platform.announcement_text_en', '공지 내용 (English)')}</Label>
          {/* 비우면 한국어 공지가 그대로 나간다 — 영어권 사용자에게 한국어 배너가 보이는 것을 막으려면 채운다. */}
          <AutoSaveField type="input" onSave={async () => save({ announcement_text_en: data.announcement_text_en })}>
            <Input value={data.announcement_text_en || ''} onChange={(e) => set('announcement_text_en', e.target.value)}
              placeholder={t('platform.announcement_text_en_ph', 'Leave empty to reuse the Korean text') as string} />
          </AutoSaveField>
        </Field>
        <FieldRow>
          <Field>
            <Label>{t('platform.severity', '중요도')}</Label>
            <AutoSaveField type="toggle" onSave={async () => save({ announcement_severity: data.announcement_severity })}>
              <SeverityRow>
                {(['info','warn','critical'] as const).map(sev => (
                  <SeverityBtn key={sev} type="button" $active={data.announcement_severity === sev} $sev={sev}
                    data-testid={`platform-severity-${sev}`}
                    onClick={() => set('announcement_severity', sev)}>
                    {sev === 'info' ? t('platform.sev.info', '안내') : sev === 'warn' ? t('platform.sev.warn', '주의') : t('platform.sev.critical', '긴급')}
                  </SeverityBtn>
                ))}
              </SeverityRow>
            </AutoSaveField>
          </Field>
          <Field>
            <Label>{t('platform.dismissible', '사용자가 닫기 가능')}</Label>
            <AutoSaveField type="toggle" onSave={async () => save({ announcement_dismissible: data.announcement_dismissible })}>
              <Switch type="button" role="switch" aria-checked={data.announcement_dismissible}
                data-testid="platform-toggle-announcement_dismissible"
                $on={data.announcement_dismissible} onClick={() => set('announcement_dismissible', !data.announcement_dismissible)}>
                <SwitchKnob $on={data.announcement_dismissible} />
              </Switch>
            </AutoSaveField>
          </Field>
        </FieldRow>
        {/* 저절로 뜨는 처리방침 개정 공지(config/policyNotices) — 여기서 쓰는 글이 아니라 안 보이던 것.
            «상단 공지가 여러 개 떠» 를 점검할 때 무엇이 떠 있는지 한 눈에(2026-12-21). 위 공지가 있으면 이것들은 가려진다. */}
        <AutoNoticeBox data-testid="platform-auto-notices">
          <Label>{t('platform.autoNotices', '저절로 뜨는 개정 공지 (지금)')}</Label>
          {autoNotices.length === 0
            ? <AutoNoticeLine>{t('platform.autoNoticesNone', '지금 떠 있는 개정 공지는 없습니다.')}</AutoNoticeLine>
            : autoNotices.map((n) => (
              <AutoNoticeLine key={n.id}>{t('platform.autoNoticeItem', '{{date}} 시행 · {{what}} — 시행일 다음 날 저절로 사라짐', { date: n.effective, what: tc(`policyNoticeShort.${n.id}`) })}</AutoNoticeLine>
            ))}
          <AutoNoticeHint>{t('platform.autoNoticesHint', '사용자에게는 한 줄로 묶여 한 번에 닫힙니다. 위 «공지 내용» 이 있으면 그것만 보이고 개정 공지는 가려집니다.')}</AutoNoticeHint>
        </AutoNoticeBox>
      </Card>

      {/* SEO / SNS 공유 메타 (사이클 N+23) */}
      <Card>
        <SectionTitle>{t('platform.seoSection', 'SEO · SNS 공유')}</SectionTitle>
        <SectionHint>
          {t('platform.seoHint', '카카오톡·페이스북·트위터 등에서 PlanQ 링크 공유 시 노출되는 제목·설명·썸네일입니다. 공개 문서(/public/posts/...) 같은 페이지는 자기 제목·요약을 우선 사용하고, 비어있으면 여기 기본값으로 fallback 합니다.')}
        </SectionHint>

        <Field>
          <Label>{t('platform.seo_title', 'SEO 기본 제목')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ seo_title: data.seo_title })}>
            <Input
              value={data.seo_title || ''}
              onChange={(e) => set('seo_title', e.target.value)}
              placeholder={t('platform.seoTitlePh', 'PlanQ — 일이 일이 되지 않게') as string}
              maxLength={255}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.seo_description', 'SEO 기본 설명')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ seo_description: data.seo_description })}>
            <Input
              value={data.seo_description || ''}
              onChange={(e) => set('seo_description', e.target.value)}
              placeholder={t('platform.seoDescPh', '업무, 프로젝트, 사람, 시간, 고객, 청구를 하나로 연결해 시간을 돈으로 바꾸는 수익성 엔진.') as string}
              maxLength={500}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.seo_keywords', 'SEO 키워드 (쉼표 구분)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ seo_keywords: data.seo_keywords })}>
            <Input
              value={data.seo_keywords || ''}
              onChange={(e) => set('seo_keywords', e.target.value)}
              placeholder={t('platform.seoKeywordsPh', '업무관리, 프로젝트관리, 고객관리, B2B SaaS, 워크스페이스') as string}
              maxLength={500}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.og_image_url', 'OG 썸네일 이미지 URL (1200×630 권장)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ og_image_url: data.og_image_url })}>
            <Input
              value={data.og_image_url || ''}
              onChange={(e) => set('og_image_url', e.target.value)}
              placeholder="https://planq.kr/og-default.png"
              maxLength={500}
            />
          </AutoSaveField>
          <OgPreviewRow>
            <OgThumb src={data.og_image_url || 'https://planq.kr/og-default.png'} alt="OG preview" />
            <OgHint>
              {t('platform.og_image_hint', '비우면 기본 썸네일(og-default.png — 슬로건 + 로고)을 사용합니다. SNS 표준 1200×630 권장.')}
            </OgHint>
          </OgPreviewRow>
        </Field>

        <Field>
          <Label>{t('platform.app_ios_url', '앱 다운로드 — iOS (App Store / TestFlight URL)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ app_ios_url: data.app_ios_url })}>
            <Input
              value={data.app_ios_url || ''}
              onChange={(e) => set('app_ios_url', e.target.value)}
              placeholder="https://apps.apple.com/app/... 또는 TestFlight 링크"
              maxLength={500}
            />
          </AutoSaveField>
        </Field>

        <Field>
          <Label>{t('platform.app_android_url', '앱 다운로드 — Android (Play Store / APK URL)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ app_android_url: data.app_android_url })}>
            <Input
              value={data.app_android_url || ''}
              onChange={(e) => set('app_android_url', e.target.value)}
              placeholder="https://play.google.com/... 또는 APK 다운로드 URL"
              maxLength={500}
            />
          </AutoSaveField>
          <OgHint>{t('platform.app_url_hint', '/app 다운로드 페이지가 방문자 환경(iOS/Android)에 맞춰 이 링크로 안내합니다. 비우면 "출시 준비 중"으로 표시됩니다.')}</OgHint>
        </Field>

        <Field>
          <Label>{t('platform.app_windows_url', '데스크탑 앱 — Windows (Microsoft Store 주소)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ app_windows_url: data.app_windows_url })}>
            <Input
              value={data.app_windows_url || ''}
              onChange={(e) => set('app_windows_url', e.target.value)}
              placeholder="https://apps.microsoft.com/detail/..."
              maxLength={500}
            />
          </AutoSaveField>
          <OgHint>{t('platform.app_windows_url_hint')}</OgHint>
        </Field>

        <Field>
          <Label>{t('platform.app_mac_url', '데스크탑 앱 — Mac (dmg URL)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ app_mac_url: data.app_mac_url })}>
            <Input
              value={data.app_mac_url || ''}
              onChange={(e) => set('app_mac_url', e.target.value)}
              placeholder="https://planq.kr/desktop/PlanQ-1.0.0-mac-universal.dmg"
              maxLength={500}
            />
          </AutoSaveField>
          <OgHint>{t('platform.app_desktop_url_hint', '/app 다운로드 페이지가 방문자 컴퓨터(Windows/Mac)에 맞춰 «앱 받기» 버튼을 답니다. 비우면 그 버튼 없이 브라우저 앱(PWA) 설치만 보입니다. https 주소만 쓰입니다.')}</OgHint>
        </Field>

        {/* 랜딩 마케팅 측정(GTM) — 비우면 꺼짐. 서버별 설정이라 dev 값은 운영에 안 간다(docs/MARKETING_TRACKING_DESIGN.md §6) */}
        <Field>
          <Label>{t('platform.gtm_container_id', '마케팅 측정 — Google 태그 관리자 컨테이너 ID')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ gtm_container_id: (data.gtm_container_id || '').trim().toUpperCase() })}>
            <Input
              value={data.gtm_container_id || ''}
              onChange={(e) => set('gtm_container_id', e.target.value)}
              placeholder="GTM-XXXXXXX"
              maxLength={20}
              data-testid="admin-gtm-container-id"
            />
          </AutoSaveField>
          <OgHint>{t('platform.gtm_hint', '넣으면 공개 소개 페이지·회원가입 화면에서만 이 컨테이너(GA4·Meta 픽셀)를 싣습니다 — 로그인 뒤 서비스 화면·공유 링크·앱에서는 싣지 않습니다. 비우면 꺼집니다. 처리방침 문구를 먼저 반영하고 넣으세요.')}</OgHint>
        </Field>
      </Card>

      <AppleLoginCard data={data} set={set} save={save} />
    </PageShell>
  );
};

// Sign in with Apple 자격 (2026-09-21) — App Store 심사 4.8.
//   넷(Services ID·Team ID·Key ID·개인키)이 다 들어가면 로그인·회원가입 화면에 [Apple로 계속하기] 가 뜬다.
//   개인키(.p8)는 **파일로 고른다** — 붙여넣기는 줄이 빠지기 쉽고, 서버가 저장 전에 서명이 되는지 본다.
//   저장된 키는 다시 보여 주지 않는다(설정 여부만). 채팅·메일로 주고받지 않게 여기서만 넣는다.
function AppleLoginCard({ data, set, save }: {
  data: PlatformSettings;
  set: <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => void;
  save: (patch: Partial<PlatformSettings> & { apple_private_key?: string }) => Promise<void>;
}) {
  const { t } = useTranslation('admin');
  const [keyErr, setKeyErr] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const callbackUrl = `${window.location.origin}/api/auth/apple/callback`;
  const ready = !!(data.apple_services_id && data.apple_team_id && data.apple_key_id && data.apple_private_key_set);

  const onPickKey = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setKeyErr(null); setKeyBusy(true);
    try {
      const text = (await f.text()).trim();
      if (!text.includes('BEGIN PRIVATE KEY')) { setKeyErr(t('platform.apple.keyNotP8', '.p8 개인키 파일이 아닙니다. Apple Developer 에서 받은 AuthKey_XXXX.p8 을 골라 주세요.') as string); return; }
      await save({ apple_private_key: text });
    } catch (err) {
      setKeyErr(`${t('platform.apple.keySaveFailed', '개인키를 저장하지 못했습니다')}: ${(err as Error).message}`);
    } finally { setKeyBusy(false); }
  };
  const clearKey = async () => {
    setKeyErr(null); setKeyBusy(true);
    try { await save({ apple_private_key: '' }); } catch (err) { setKeyErr((err as Error).message); } finally { setKeyBusy(false); }
  };

  const idField = (key: 'apple_services_id' | 'apple_team_id' | 'apple_key_id', label: string, placeholder: string, max: number) => (
    <Field>
      <Label>{label}</Label>
      <AutoSaveField type="input" onSave={async () => save({ [key]: (data[key] || '').trim() })}>
        <Input value={data[key] || ''} onChange={(e) => set(key, e.target.value)} placeholder={placeholder} maxLength={max} data-testid={`apple-${key}`} />
      </AutoSaveField>
    </Field>
  );

  return (
    <Card data-testid="apple-login-card">
      <SectionTitle>{t('platform.apple.title', 'Apple 로그인')}</SectionTitle>
      <SectionHint>{t('platform.apple.hint', '네 가지가 모두 들어가면 로그인·회원가입 화면에 [Apple로 계속하기] 가 나타납니다. 값은 Apple Developer > Certificates, Identifiers & Profiles 에서 확인합니다.')}</SectionHint>
      <StatusLine $on={ready} data-testid="apple-status">
        {ready ? t('platform.apple.on', '켜짐 — 로그인 화면에 Apple 버튼이 보입니다') : t('platform.apple.off', '꺼짐 — 네 가지 중 비어 있는 것이 있습니다')}
      </StatusLine>
      {idField('apple_services_id', t('platform.apple.servicesId', 'Services ID (웹 로그인용 식별자)') as string, 'kr.planq.signin', 200)}
      <FieldRow>
        {idField('apple_team_id', t('platform.apple.teamId', 'Team ID') as string, 'ABCDE12345', 10)}
        {idField('apple_key_id', t('platform.apple.keyId', 'Key ID') as string, 'ABCDE12345', 10)}
      </FieldRow>
      <Field>
        <Label>{t('platform.apple.privateKey', '개인키 (.p8 파일)')}</Label>
        <KeyRow>
          <KeyState $on={!!data.apple_private_key_set}>
            {data.apple_private_key_set ? t('platform.apple.keySet', '저장됨 (보안상 다시 표시하지 않습니다)') : t('platform.apple.keyUnset', '없음')}
          </KeyState>
          {/* autosave-exempt: 파일 선택 자체가 저장 행위다(입력란이 아니다) */}
          <SmallBtn type="button" disabled={keyBusy} onClick={() => fileRef.current?.click()} data-testid="apple-key-pick">
            {data.apple_private_key_set ? t('platform.apple.replaceKey', '파일 바꾸기') : t('platform.apple.pickKey', '파일 선택')}
          </SmallBtn>
          {data.apple_private_key_set && (
            <SmallBtn type="button" disabled={keyBusy} onClick={clearKey}>{t('platform.apple.clearKey', '지우기')}</SmallBtn>
          )}
          <input ref={fileRef} type="file" accept=".p8,text/plain" hidden onChange={onPickKey} />
        </KeyRow>
        {keyErr && <KeyErr role="alert">{keyErr}</KeyErr>}
      </Field>
      <Field>
        <Label>{t('platform.apple.returnUrl', 'Apple 에 등록할 Return URL')}</Label>
        <CodeLine>{callbackUrl}</CodeLine>
        <OgHint>{t('platform.apple.returnHint', 'Services ID 설정의 Website URLs 에 이 서버의 도메인과 이 주소를 등록합니다. 개발 서버와 운영 서버는 각각 따로 넣어야 합니다.')}</OgHint>
      </Field>
    </Card>
  );
}

export default AdminPlatformSettingsPage;

const Card = styled.section`
  background: #FFFFFF;
  border-radius: 14px;
  padding: 28px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 720px;
  margin-bottom: 16px;
`;
const SectionTitle = styled.h3`
  margin: 0; font-size: 0.9375rem; font-weight: 700; color: #0F172A;
`;
const AutoNoticeBox = styled.div`margin-top: 16px; padding-top: 14px; border-top: 1px solid #e2e8f0;`;
const AutoNoticeLine = styled.div`font-size: 0.8125rem; color: #334155; line-height: 1.6;`;
const SectionHint = styled.p`
  margin: -12px 0 0; font-size: 0.75rem; color: #64748B; line-height: 1.6;
`;
// SectionHint 의 -12px 은 Card gap(20px) 상쇄용 — gap 없는 상자 안에서는 윗줄을 덮는다.
const AutoNoticeHint = styled(SectionHint)`margin-top: 8px;`;
const FieldRow = styled.div`
  display: grid; grid-template-columns: 1fr 1fr; gap: 16px;
`;
const ToggleRow = styled.div`
  display: flex; align-items: center; gap: 12px;
`;
const ToggleHint = styled.span`font-size: 0.8125rem; color: #475569;`;
const Switch = styled.button<{ $on: boolean }>`
  width: 40px; height: 22px; border-radius: 11px; padding: 0;
  background: ${p => p.$on ? '#14B8A6' : '#CBD5E1'};
  border: none; cursor: pointer; position: relative;
  transition: background 0.15s;
`;
const SwitchKnob = styled.div<{ $on: boolean }>`
  position: absolute; top: 2px; left: ${p => p.$on ? '20px' : '2px'};
  width: 18px; height: 18px; border-radius: 50%;
  background: #FFFFFF; transition: left 0.15s;
`;
const SeverityRow = styled.div`display: flex; gap: 6px;`;
const SeverityBtn = styled.button<{ $active: boolean; $sev: 'info'|'warn'|'critical' }>`
  padding: 6px 12px; border-radius: 6px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  background: ${p => !p.$active ? '#FFFFFF' : (p.$sev === 'critical' ? '#FEF2F2' : p.$sev === 'warn' ? '#FEF3C7' : '#F0FDFA')};
  color: ${p => !p.$active ? '#64748B' : (p.$sev === 'critical' ? '#B91C1C' : p.$sev === 'warn' ? '#92400E' : '#0F766E')};
  border: 1px solid ${p => !p.$active ? '#E2E8F0' : (p.$sev === 'critical' ? '#FECACA' : p.$sev === 'warn' ? '#FDE68A' : '#99F6E4')};
  &:hover { border-color: #14B8A6; }
`;
const Hint = styled.p`
  margin: 0 0 8px;
  font-size: 0.8125rem;
  color: #64748B;
  line-height: 1.6;
`;
const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;
const Label = styled.label`
  font-size: 0.8125rem;
  font-weight: 600;
  color: #334155;
`;
const Input = styled.input`
  /* 2026-10-22 — width 가 없어 브라우저 기본 폭(~177px)이었고, AutoSaveField 배지(Wrapper 오른쪽 8px)는
     카드 끝에서 돌았다(Irene: "저장아이콘도 입력란 안에서 도는게 기본"). AdminBillingSettingsPage 와 같은 수리 —
     입력란이 Wrapper 폭을 채우면 배지가 입력란 안 오른쪽에 온다. 오른쪽 40px 은 배지 자리(글자가 밑에 깔리지 않게). */
  display: block;   /* inline 이면 줄 높이 여백만큼 감싸는 칸이 입력란보다 커져 배지가 아래로 처진다 */
  width: 100%;
  box-sizing: border-box;
  height: 38px;
  padding: 0 40px 0 12px;
  font-size: 0.875rem;
  color: #0F172A;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  background: #FFFFFF;
  font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  &::placeholder { color: #94A3B8; }
`;
const OgPreviewRow = styled.div`
  display: flex; gap: 16px; align-items: flex-start;
  padding: 12px; border: 1px dashed #E2E8F0; border-radius: 8px;
  background: #F8FAFC;
`;
const OgThumb = styled.img`
  width: 240px; height: 126px; object-fit: cover;
  border-radius: 6px; border: 1px solid #E2E8F0; background: #FFFFFF;
  flex-shrink: 0;
`;
const OgHint = styled.div`
  font-size: 0.75rem; color: #64748B; line-height: 1.6;
  flex: 1;
`;
const Skeleton = styled.div`
  height: 200px;
  background: linear-gradient(90deg, #F1F5F9 0%, #E2E8F0 50%, #F1F5F9 100%);
  background-size: 200% 100%;
  border-radius: 8px;
  animation: shimmer 1.5s infinite;
  @keyframes shimmer {
    0% { background-position: -200% 0; }
    100% { background-position: 200% 0; }
  }
`;
const StatusLine = styled.div<{ $on: boolean }>`
  font-size: 0.8125rem; font-weight: 600; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
`;
const KeyRow = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const KeyState = styled.span<{ $on: boolean }>`
  font-size: 0.8125rem; color: ${(p) => (p.$on ? '#0F766E' : '#94A3B8')}; margin-right: 4px;
`;
const SmallBtn = styled.button`
  height: 32px; padding: 0 12px; border-radius: 8px; font-size: 0.8125rem; font-weight: 600;
  background: #FFFFFF; color: #334155; border: 1px solid #CBD5E1; cursor: pointer; font-family: inherit;
  &:hover:not(:disabled) { border-color: #14B8A6; color: #0F766E; }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;
const KeyErr = styled.div`font-size: 0.75rem; color: #B91C1C;`;
const CodeLine = styled.code`
  font-size: 0.8125rem; color: #0F172A; background: #F1F5F9; border-radius: 6px; padding: 8px 10px;
  word-break: break-all; user-select: all;
`;
