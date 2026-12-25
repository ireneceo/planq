// components/Clients/ClientTimeline.tsx — 고객 통합 타임라인의 **행 렌더링 한 벌**
//
// Q sale 상세·우측 패널이 같은 것을 그린다(옛 고객 타임라인 페이지는 2026-10-16 Q sale 로 합쳤다).
// 베껴 두면 갈라진다 — 채널이 늘 때 한쪽에만 붙고, 늘어난 type 이 색 표에 없으면
// 그 행이 통째로 죽는다(memory feedback_copied_component_drifts_extract_shell).
//
// ★ 모르는 type 은 **보이게** 렌더한다. 기본값으로 조용히 떨어뜨리지 않는다
//   (memory feedback_unknown_state_silent_default).
import styled from 'styled-components';
import { listRowTitleCss } from '../../theme/tokens';
import { useTranslation } from 'react-i18next';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import type { TimelineItem, TimelineType } from '../../services/sale';

type Props = {
  items: TimelineItem[];
  onOpen?: (item: TimelineItem) => void;
  /** 항목 우측에 붙는 버튼 등 (예: 자동 기록 "확인함", 상담 기록 삭제) */
  renderActions?: (item: TimelineItem) => React.ReactNode;
  emptyText?: string;
  /** 항목 본문 아래에 펼쳐 보이는 것(예: 상담 메일 이력의 전체 본문) — 없으면 한 줄 미리보기만 */
  renderBelow?: (item: TimelineItem) => React.ReactNode;
};

const TYPE_COLOR: Record<TimelineType, { bg: string; fg: string }> = {
  chat: { bg: '#F0FDFA', fg: '#0F766E' },
  email: { bg: '#EFF6FF', fg: '#1D4ED8' },   // 받은 메일(고객 → 우리)
  task: { bg: '#FEF3C7', fg: '#92400E' },
  invoice: { bg: '#F0FDFA', fg: '#0F766E' },
  interaction: { bg: '#FDF4FF', fg: '#A21CAF' },
  stage: { bg: '#F1F5F9', fg: '#334155' },
  guest: { bg: '#FFF7ED', fg: '#C2410C' },
  // 메모 — 어디에 썼든 "사람이 남긴 말" 이라 한 색으로 묶는다(출처는 아래 meta.on 으로 따로 말한다).
  note: { bg: '#F5F3FF', fg: '#6D28D9' },
};
const FALLBACK_COLOR = { bg: '#F1F5F9', fg: '#475569' };
// 보낸 메일(우리 → 고객) — 받은 메일과 한눈에 갈리게 다른 색(청록 = 우리 쪽 브랜드 색)
const EMAIL_OUT_COLOR = { bg: '#F0FDFA', fg: '#0F766E' };

export default function ClientTimeline({ items, onOpen, renderActions, emptyText, renderBelow }: Props) {
  const { t } = useTranslation('qsale');
  const { formatTimeAgo, formatDateTime } = useTimeFormat();
  // i18n 호출을 좁은 모양으로 감싼다 — TFunction 타입을 그대로 넘기면 헬퍼 시그니처와 안 맞는다
  const label = (key: string, vars?: Record<string, string | number>): string =>
    t(key, { defaultValue: key, ...(vars || {}) }) as string;

  if (!items.length) {
    return <Empty>{emptyText || (t('timeline.empty', { defaultValue: '아직 기록이 없습니다' }) as string)}</Empty>;
  }

  return (
    <List>
      {items.map((it) => {
        const meta = (it.meta || {}) as Record<string, unknown>;
        // ★ 2026-10-20 (Irene: *"히스토리에서 우리가 보낸 메일도 고객메일처럼 나와. 우리가 보낸 거랑 받은 거랑 알게 표시해줘"*)
        //   메일은 배지 자체가 방향을 말한다 — «받은 메일»(파랑) / «보낸 메일»(청록). 옛날엔 맨 아래 작은 칩에
        //   전화용 글자(«받은»/«건»)로만 나와 보낸 메일이 고객 메일처럼 읽혔다.
        const mailDir = it.type === 'email' ? (meta.direction === 'outbound' ? 'out' : meta.direction === 'inbound' ? 'in' : null) : null;
        const color = mailDir === 'out' ? EMAIL_OUT_COLOR : (TYPE_COLOR[it.type] || FALLBACK_COLOR);
        const clickable = !!onOpen;
        return (
          <Row key={`${it.type}-${it.id}`} $clickable={clickable}
            data-timeline-type={it.type}
            onClick={clickable ? () => onOpen?.(it) : undefined}>
            <TypeBadge style={{ background: color.bg, color: color.fg }} data-mail-direction={mailDir || undefined}>
              {mailDir
                ? t(mailDir === 'out' ? 'timeline.emailOut' : 'timeline.emailIn') as string
                : t(`timeline.channel.${it.type}`, { defaultValue: it.type }) as string}
            </TypeBadge>
            <Body>
              <RowTitle>{titleOf(it, meta, label)}</RowTitle>
              {it.preview && <Preview>{it.preview}</Preview>}
              <Metas>
                {it.type === 'interaction' && typeof meta.kind === 'string' && (
                  <Meta>{t(`record.kind.${meta.kind}`, { defaultValue: String(meta.kind) }) as string}</Meta>
                )}
                {it.type === 'interaction' && typeof meta.direction === 'string' && (
                  <Meta>{t(`record.direction.${meta.direction}`, { defaultValue: String(meta.direction) }) as string}</Meta>
                )}
                {it.type === 'interaction' && typeof meta.duration_seconds === 'number' && meta.duration_seconds > 0 && (
                  <Meta>{Math.round((meta.duration_seconds as number) / 60)}분</Meta>
                )}
                {it.type === 'interaction' && meta.origin === 'auto' && (
                  <Meta>{t('record.auto', { defaultValue: '자동' }) as string}</Meta>
                )}
                {it.type === 'interaction' && meta.origin === 'auto' && meta.reviewed === false && (
                  <MetaWarn>{t('record.unreviewed', { defaultValue: '미확인' }) as string}</MetaWarn>
                )}
                {it.type === 'stage' && meta.origin === 'auto' && (
                  <Meta>{t('record.auto', { defaultValue: '자동' }) as string}</Meta>
                )}
                {it.type === 'invoice' && typeof meta.grand_total === 'number' && (
                  <Meta>{Number(meta.grand_total).toLocaleString()} {String(meta.currency || 'KRW')}</Meta>
                )}
                {/* 받은 메일은 누가 보냈는지 — 고객 쪽 여러 사람이 쓰는 경우가 있다 */}
                {mailDir === 'in' && typeof meta.from_email === 'string' && meta.from_email && (
                  <Meta>{t('timeline.emailFrom', { from: meta.from_email }) as string}</Meta>
                )}
              </Metas>
              {renderBelow?.(it)}
            </Body>
            <Right>
              <TimeCell title={formatDateTime(it.at)}>{formatTimeAgo(it.at)}</TimeCell>
              {renderActions?.(it)}
            </Right>
          </Row>
        );
      })}
    </List>
  );
}

function titleOf(
  it: TimelineItem,
  meta: Record<string, unknown>,
  label: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (it.type === 'stage') {
    const from = meta.from ? label(`stage.${meta.from}`) : '—';
    const to = label(`stage.${meta.to}`);
    const line = label('timeline.stageChanged', { from, to });
    // ★ 2026-09-13 (Irene: "단계 / 영업 외 → 문의 · saved_from:email_thread … 이해 안가게 표시하는 건
    //   전혀 없게 할 수 있어?") — `reason` 을 **검증 없이 이어붙이고 있었다.**
    //   서버가 넣던 개발자용 표식(`saved_from:email_thread`)이 그대로 사람 눈에 나갔다.
    //   서버는 사람 말로 남기게 고쳤지만 **이미 저장된 과거 행은 그대로다** — 화면에서도 막는다.
    //   판정: `영문키:값` 꼴(공백 없는 코드형)은 사람에게 보여줄 문장이 아니다.
    const reason = meta.reason ? String(meta.reason).trim() : '';
    const looksLikeCode = /^[a-z][a-z0-9_]*:[a-z0-9_.-]+$/i.test(reason);
    // 서버가 남기는 자동 사유는 코드(`booking_request` 등, 2026-10-08 0-I) — 사전에 있으면 번역해 보인다.
    //   사람이 직접 쓴 사유·옛 한국어 행은 사전에 없으므로 그대로 그린다.
    const codeKey = /^[a-z][a-z0-9_]*$/.test(reason) ? `stageReason.${reason}` : '';
    const coded = codeKey ? label(codeKey) : '';
    const shown = coded && coded !== codeKey ? coded : reason;
    return shown && !looksLikeCode ? `${line} · ${shown}` : line;
  }
  if (it.type === 'guest') {
    return meta.event === 'account_requested' ? label('timeline.guestAccountRequested') : label('timeline.guestIssued');
  }
  // ★ 2026-09-13 — 메모는 **어디에 쓴 것인지**가 제목이다. 저장은 원래 자리에 그대로 두고 읽을 때만
  //   모으므로(서버 clientTimeline 의 note 채널), 섞어만 놓고 출처가 없으면 "이게 어디 메모였지" 가 된다.
  //   배지는 "메모", 제목은 **출처**, 본문은 preview — 세 줄이 각자 다른 말을 한다.
  if (it.type === 'note') {
    const on = typeof meta.on === 'string' ? meta.on : '';
    return on ? label(`timeline.noteOn.${on}`) : label('timeline.channel.note');
  }
  if (it.title) return it.title;
  return label(`timeline.channel.${it.type}`);
}

const List = styled.div`display: flex; flex-direction: column; gap: 8px; container: tllist / inline-size;`;
const Row = styled.div<{ $clickable: boolean }>`
  display: grid; grid-template-columns: 76px 1fr auto; gap: 12px; align-items: start;
  width: 100%; text-align: left;
  padding: 12px 14px; border-radius: 12px;
  background: #fff; border: 1px solid #E2E8F0;
  cursor: ${(p) => (p.$clickable ? 'pointer' : 'default')};
  transition: border-color 0.15s, box-shadow 0.15s;
  &:hover { border-color: ${(p) => (p.$clickable ? '#CBD5E1' : '#E2E8F0')}; }
  @media (max-width: 640px) { grid-template-columns: 64px 1fr; }
`;
/* 장식 배지는 높이를 고정하지 않는다 — 글자 크기 배율을 따라가야 하고, 컨트롤 높이 토큰(36/40/44)과도 무관하다 */
const TypeBadge = styled.span`
  display: inline-flex; align-items: center; justify-content: center;
  padding: 4px 8px; border-radius: 999px; line-height: 1.2;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
`;
const Body = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 3px;`;
const RowTitle = styled.div`
  ${listRowTitleCss} font-weight: 600; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Preview = styled.div`font-size: 0.8125rem; color: #64748B; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Metas = styled.div`display: flex; gap: 6px; flex-wrap: wrap; margin-top: 2px;`;
const Meta = styled.span`font-size: 0.6875rem; font-weight: 600; color: #475569; background: #F1F5F9; border-radius: 999px; padding: 1px 8px;`;
const MetaWarn = styled(Meta)`color: #9A3412; background: #FFEDD5;`;
const Right = styled.div`display: flex; align-items: center; gap: 8px; flex-shrink: 0;
  @media (max-width: 640px) { grid-column: 2; justify-content: flex-start; }
  /* 옆 칸이 있는 노트북 폭 — 버튼 줄이 본문 옆이면 제목이 34px 로 눌렸다(2026-12-25). 폰과 같은 모양 */
  @container tllist (max-width: 560px) { grid-column: 2; justify-content: flex-start; flex-wrap: wrap; }`;
const TimeCell = styled.div`font-size: 0.75rem; color: #94A3B8; white-space: nowrap;`;
const Empty = styled.div`
  display: flex; align-items: center; justify-content: center;
  padding: 48px 24px; font-size: 0.8125rem; color: #94A3B8;
  background: #fff; border: 1px dashed #E2E8F0; border-radius: 12px;
`;
