// 서명 요청 1단계 — «서명 자리» (docs/SIGNATURE_ITEMS_DESIGN.md §2-1·§9, 2026-10-05)
//
// Irene: *"UI/UX 에서 바로 알아야 하는 거야."* — 서명은 **서명 항목 칸에만** 들어간다는 사실을 이 단계가 말한다.
//   · 문서에 있는 서명자(서명 칸 기준) 목록 — 이름표·보내는/받는 쪽을 여기서 바로 고친다(문서에 저장)
//   · 본문에 손으로 적은 «서명: ____ / 서명일: ____ / 회사 스탬프:» 를 찾아 [서명 항목으로 바꾸기]
//   · 자리가 하나도 없으면 보낼 수 없다고 말하고 [문서 끝에 추가]
// 문서 저장은 부모가 한다(onSaveDoc) — 같은 문서를 두 곳에서 PUT 하지 않는다.
import React, { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  readSignerItems, findManualSignatureSpots, replaceManualSpots, applySignerSettings, removeSignatureFields,
  applySignCaption, captionOf, CAPTION_MAX, appendRosterField, removeRosterField,
} from '../../utils/signatureFields';
import DocNameChips from './DocNameChips';
import { findContractNames } from '../../utils/contractNames';
import { circledNo } from './SignatureField';
import spotsApi from '../../../../dev-backend/utils/signatureSpots.js';


interface Props {
  contentJson: unknown;
  busy: boolean;
  /** 서명 요청이 살아 있어 문서가 잠겼다 — 보여주기만 한다 */
  locked?: boolean;
  /** 문서를 바꿔 저장한다 — 변환은 저장 줄에서 그 순간의 최신 문서에 얹힌다 */
  onSaveDoc: (transform: (doc: unknown) => unknown) => Promise<boolean>;
  /** 타이핑 중 — 화면 문서만 바꾼다([다음] 판정이 방금 친 글자를 안다) */
  onStageDoc: (transform: (doc: unknown) => unknown) => void;
  /** 칸을 떠날 때 — 바뀐 것을 저장 줄에 올린다 */
  onFlushDoc: () => Promise<boolean>;
  onOpenEditor?: () => void;
}

const SignatureSpotsStep: React.FC<Props> = ({ contentJson, busy: busyIn, locked = false, onSaveDoc, onStageDoc, onFlushDoc, onOpenEditor }) => {
  const { t } = useTranslation('qdocs');
  // 구조를 바꾸는 버튼(바꾸기·추가·모두 빼기)만 저장 중에 잠근다. 글자 입력·쪽 고르기는 저장 중에도 된다(2026-10-21)
  const busy = busyIn || locked;
  const signers = useMemo(() => readSignerItems(contentJson), [contentJson]);
  const docNames = useMemo(() => findContractNames(contentJson), [contentJson]);
  const spots = useMemo(() => (signers.length ? [] : findManualSignatureSpots(contentJson)), [contentJson, signers.length]);
  // 서명 칸 이름(2026-10-16, Irene: *"서명 1, 서명 2가 뭔지 모르겠어. 사인인지 회사 스탬프인지 … 입력란 넣은 사람이 참조 넣어야지"*)
  //   한 사람에게 칸이 둘 이상이면 이름이 있어야 다음으로 간다(PostSignatureModal) — 서명하는 사람은 이 이름만 보고 칸을 채운다.
  //   입력 중 글자는 caps 에, 문서에는 다듬은 값(captionOf)을 바로 반영하고 떠날 때 저장한다.
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [labels, setLabels] = useState<Record<number, string>>({});
  // 서명 자리 모두 빼기 — 서명 받을 문서가 아닌데 칸을 넣었을 때(2026-10-15, Irene: "잘못 넣었을 때 해결방법이 없네").
  //   잠긴 문서(살아 있는 요청)는 서버도 409 로 막는다 — 버튼을 아예 그리지 않는다.
  const [removeOpen, setRemoveOpen] = useState(false);
  const partyText = (p: 'us' | 'them') => (p === 'us'
    ? t('editor.sigFieldUs', { defaultValue: '보내는 쪽' })
    : t('editor.sigFieldThem', { defaultValue: '받는 쪽' })) as string;

  const convertSpots = async () => {
    const parties: Record<number, 'us' | 'them'> = {};
    spots.forEach((s) => { if (!parties[s.slot]) parties[s.slot] = s.slot === 1 ? 'us' : 'them'; });
    await onSaveDoc((doc) => replaceManualSpots(doc, spots, parties, t('sign.spots.sealCaption', { defaultValue: '도장' }) as string));
  };
  const addAtEnd = async () => {
    await onSaveDoc((cur) => {
      let doc: { type: string; content?: unknown[] } = { type: 'doc', content: [] };
      try { doc = (typeof cur === 'string' ? JSON.parse(cur) : cur) as typeof doc || doc; } catch { /* 빈 문서 */ }
      return {
        ...doc, type: 'doc',
        content: [
          ...((doc.content as unknown[]) || []),
          ...spotsApi.defaultSignatureSpots(),   // Cue 의 파일 → 문서와 같은 네 칸(한 벌)
        ],
      };
    });
  };

  const counts = spots.reduce((a, s) => { a[s.item] = (a[s.item] || 0) + 1; return a; }, {} as Record<string, number>);

  return (
    <Wrap data-testid="sign-step-spots">
      {locked && <Locked data-testid="sign-spots-locked">{t('sign.spots.locked', { defaultValue: '서명 요청을 보낸 문서라 서명 자리는 바꿀 수 없어요. 아래 자리에 서명할 사람을 더 지정할 수는 있어요.' })}</Locked>}
      <Hint>{t('sign.spots.hint', { defaultValue: '서명·서명일·이름이 들어갈 자리예요. 서명은 이 자리에만 들어가요.' })}</Hint>

      {signers.length > 0 && (
        <List>
          {signers.map((s) => (s.group ? (
            // 서명자 명단 칸(2026-12-11 docs/SIGN_GROUP_DESIGN.md §2-1) — 쪽·칸 이름은 묻지 않는다(사람마다 다르고, 표 안에 이름·서명일이 있다)
            <Row key={s.slot} data-testid={`sign-spot-${s.slot}`} data-roster="1">
              <Top>
                <No $flat>{circledNo(s.slot)}</No>
                <RosterBody>
                  <RosterTitle>{t('sign.spots.rosterName', { defaultValue: '서명자 명단' })}</RosterTitle>
                  <NameHint>{t('sign.spots.rosterHint', { defaultValue: '여러 명이 이 칸에 서명해요. 사람은 다음 단계에서 넣어요.' })}</NameHint>
                </RosterBody>
                {!locked && (
                  <RemoveBtn type="button" data-testid="sign-spot-roster-remove" disabled={busy}
                    onClick={() => void onSaveDoc((doc) => removeRosterField(doc))}>
                    {t('sign.spots.rosterRemove', { defaultValue: '빼기' })}
                  </RemoveBtn>
                )}
              </Top>
            </Row>
          ) : (
            <Row key={s.slot} data-testid={`sign-spot-${s.slot}`}>
              {/* 2026-10-21 Irene «보내는 쪽 받는 쪽 이게 뭐야? 뭘 쓰라는지 모르겠다. 회사명? 이메일?» —
                  입력칸에 라벨이 없고 placeholder 가 «보내는 쪽» 이라 값이 든 것처럼 보였고, 옆 토글도 같은 글자였다.
                  칸마다 무엇을 정하는지 라벨을 붙이고, 토글은 서명 방식까지 말한다. 저장 값(party·label)은 그대로. */}
              <Top>
                <No>{circledNo(s.slot)}</No>
                <Fields>
                  <Field>
                    <FieldLabel>{t('sign.spots.partyLabel', { defaultValue: '누가 서명하나요' })}</FieldLabel>
                    <PartyToggle role="radiogroup" aria-label={t('sign.spots.partyLabel', { defaultValue: '누가 서명하나요' }) as string}>
                      {(['us', 'them'] as const).map((p) => (
                        <PartyBtn key={p} type="button" role="radio" aria-checked={s.party === p} $on={s.party === p} disabled={locked}
                          data-testid={`sign-party-${s.slot}-${p}`}
                          onClick={() => { if (s.party !== p) void onSaveDoc((doc) => applySignerSettings(doc, s.slot, { party: p })); }}>
                          {p === 'us'
                            ? t('sign.spots.partyUsLong', { defaultValue: '우리 쪽 · 앱에서 서명' })
                            : t('sign.spots.partyThemLong', { defaultValue: '상대방 · 메일로 서명' })}
                        </PartyBtn>
                      ))}
                    </PartyToggle>
                  </Field>
                  <Field $grow>
                    <FieldLabel>
                      {t('sign.spots.nameLabel', { defaultValue: '문서에 보일 이름' })}
                      <Optional>{t('sign.spots.optional', { defaultValue: '선택' })}</Optional>
                    </FieldLabel>
                    <LabelInput
                      data-testid={`sign-label-${s.slot}`}
                      value={labels[s.slot] ?? (s.label || '')}
                      placeholder={(s.party === 'us'
                        ? t('sign.spots.namePhUs', { defaultValue: '예: (주)우리회사 대표 홍길동' })
                        : t('sign.spots.namePhThem', { defaultValue: '예: 고객사 이름 · 담당자' })) as string}
                      aria-label={t('sign.spots.nameLabel', { defaultValue: '문서에 보일 이름' }) as string}
                      disabled={locked}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setLabels((m) => ({ ...m, [s.slot]: raw }));
                        const v = raw.trim();
                        if (v !== (s.label || '')) onStageDoc((doc) => applySignerSettings(doc, s.slot, { label: v || null }));
                      }}
                      onBlur={() => { void onFlushDoc(); }}
                    />
                  </Field>
                </Fields>
              </Top>
              {!locked && (
                <DocNameChips names={docNames} current={labels[s.slot] ?? (s.label || '')} testid={`sign-label-names-${s.slot}`}
                  onPick={(name) => { setLabels((m) => ({ ...m, [s.slot]: name })); void onSaveDoc((doc) => applySignerSettings(doc, s.slot, { label: name })); }} />
              )}
              <NameHint>
                {t('sign.spots.nameHint', { party: partyText(s.party), defaultValue: '서명 칸 위에 찍히는 이름이에요. 비워 두면 «{{party}}» 라고 찍혀요. 이메일은 다음 단계에서 정해요.' })}
              </NameHint>
              <Items>
                <Item>{t('sign.spots.signN', { n: s.sign, defaultValue: '서명 {{n}}칸' })}</Item>
                {s.date && <Item>{t('editor.sigItemDate', { defaultValue: '서명일' })}</Item>}
                {s.name && <Item>{t('editor.sigItemName', { defaultValue: '이름' })}</Item>}
              </Items>
              {/* 칸이 둘 이상일 때만 이름을 묻는다 — 하나면 «서명» 으로 충분하다 */}
              {s.sign > 1 && (
                <Caps data-testid={`sign-spot-${s.slot}-captions`}>
                  <CapsHint>{t('sign.spots.captionHint', { defaultValue: '서명 칸이 여러 개예요. 칸마다 무엇을 넣을지 적어 주세요 — 서명하는 분은 이 이름을 보고 채워요.' })}</CapsHint>
                  {s.captions.map((c, i) => {
                    const key = `${s.slot}-${i}`;
                    const val = caps[key] ?? (c || '');
                    const missing = !val.trim();
                    return (
                      <CapRow key={key}>
                        <CapNo>{t('sign.spots.captionNo', { n: i + 1, defaultValue: '칸 {{n}}' })}</CapNo>
                        <CapInput
                          data-testid={`sign-spot-${s.slot}-caption-${i}`}
                          value={val} maxLength={CAPTION_MAX} disabled={locked} $missing={missing && !locked}
                          placeholder={(i === 0
                            ? t('sign.spots.captionPh1', { defaultValue: '예: 대표자 사인' })
                            : t('sign.spots.captionPh2', { defaultValue: '예: 회사 스탬프' })) as string}
                          aria-label={t('sign.spots.captionAria', { n: i + 1, defaultValue: '서명 칸 {{n}} 이름' }) as string}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setCaps((m) => ({ ...m, [key]: raw }));
                            const v = captionOf(raw);
                            if (v !== (c || null)) onStageDoc((doc) => applySignCaption(doc, s.slot, i, v));
                          }}
                          onBlur={() => { void onFlushDoc(); }}
                        />
                      </CapRow>
                    );
                  })}
                </Caps>
              )}
            </Row>
          )))}
        </List>
      )}

      {/* 명단 칸이 아직 없으면 글자 버튼 하나 — 1:1 칸(대표 서명)과 섞어 쓸 수 있다 */}
      {signers.length > 0 && !locked && !signers.some((s) => s.group) && (
        <AddRosterLink type="button" data-testid="sign-spots-add-roster-more" disabled={busy}
          onClick={() => void onSaveDoc((doc) => appendRosterField(doc))}>
          {t('sign.spots.addRosterMore', { defaultValue: '+ 서명자 명단 추가 (여러 명)' })}
        </AddRosterLink>
      )}

      {/* 확인은 이 자리에서 한 줄로 묻는다 — 서명 창 위에 확인창을 또 띄우지 않는다(팝업 위 팝업 금지) */}
      {signers.length > 0 && !locked && (removeOpen ? (
        <RemoveConfirm data-testid="sign-spots-remove-confirm">
          <RemoveConfirmText>
            {t('sign.spots.removeMessage', { defaultValue: '서명 칸(서명·서명일·이름)을 모두 지웁니다. 나머지 본문은 그대로예요. 손으로 적은 «서명: ____» 를 바꿔 넣었던 경우 그 글자는 돌아오지 않아요.' })}
          </RemoveConfirmText>
          <Btns>
            <RemoveBtn type="button" data-testid="sign-spots-remove-ok" disabled={busy}
              onClick={async () => { await onSaveDoc((doc) => removeSignatureFields(doc)); setRemoveOpen(false); }}>
              {t('sign.spots.removeConfirm', { defaultValue: '모두 빼기' })}
            </RemoveBtn>
            <Secondary type="button" disabled={busy} onClick={() => setRemoveOpen(false)}>
              {t('sign.spots.removeCancel', { defaultValue: '그대로 두기' })}
            </Secondary>
          </Btns>
        </RemoveConfirm>
      ) : (
        <RemoveRow>
          <RemoveBtn type="button" data-testid="sign-spots-remove-all" disabled={busy} onClick={() => setRemoveOpen(true)}>
            {t('sign.spots.removeAll', { defaultValue: '서명 자리 모두 빼기' })}
          </RemoveBtn>
          <RemoveHint>{t('sign.spots.removeHint', { defaultValue: '서명 받을 문서가 아니면 빼서 보통 문서로 되돌려요.' })}</RemoveHint>
        </RemoveRow>
      ))}

      {signers.length === 0 && spots.length > 0 && (
        <Found data-testid="sign-spots-found">
          <FoundTitle>{t('sign.spots.foundTitle', { n: spots.length, defaultValue: '본문에 손으로 적은 서명 자리 {{n}}곳을 찾았어요' })}</FoundTitle>
          <FoundBody>
            {t('sign.spots.foundBody', {
              sign: counts.sign || 0, date: counts.date || 0, people: new Set(spots.map((s) => s.slot)).size,
              defaultValue: '{{people}}명 · 서명(사인·스탬프) {{sign}} · 서명일 {{date}}. 글자로 적은 자리에는 아무것도 들어가지 않아요 — 서명 항목으로 바꾸면 그 자리에 들어갑니다.',
            })}
          </FoundBody>
          <SpotList>
            {spots.filter((s) => s.label).map((s) => <li key={s.index}>{circledNo(s.slot)} {s.label}</li>)}
          </SpotList>
          <Primary type="button" data-testid="sign-spots-convert" disabled={busy} onClick={() => void convertSpots()}>
            {t('sign.spots.convert', { defaultValue: '이 자리들을 서명 항목으로 바꾸기' })}
          </Primary>
        </Found>
      )}

      {signers.length === 0 && spots.length === 0 && (
        <Empty data-testid="sign-spots-empty">
          <EmptyTitle>{t('sign.spots.emptyTitle', { defaultValue: '이 문서에는 서명 자리가 없어 보낼 수 없어요' })}</EmptyTitle>
          <EmptyBody>{t('sign.spots.emptyBody', { defaultValue: '[문서 끝에 서명 자리 추가]를 누르면 본문은 그대로 두고 맨 아래에 보내는 쪽·받는 쪽의 서명 칸과 서명일이 붙어요. 넣은 뒤 «문서 미리보기» 로 바로 볼 수 있고, 아직 아무에게도 보내지 않아요. 다른 위치에 두려면 [편집에서 직접 넣기]를 누르세요.' })}</EmptyBody>
          <Btns>
            <Primary type="button" data-testid="sign-spots-add-end" disabled={busy} onClick={() => void addAtEnd()}>
              {t('sign.spots.addEnd', { defaultValue: '+ 문서 끝에 서명 자리 추가' })}
            </Primary>
            <Primary type="button" data-testid="sign-spots-add-roster" disabled={busy} onClick={() => void onSaveDoc((doc) => appendRosterField(doc))}>
              {t('sign.spots.addRoster', { defaultValue: '+ 여러 명 서명자 명단 넣기' })}
            </Primary>
            {onOpenEditor && (
              <Secondary type="button" disabled={busy} onClick={onOpenEditor}>
                {t('sign.spots.openEditor', { defaultValue: '편집에서 직접 넣기' })}
              </Secondary>
            )}
          </Btns>
        </Empty>
      )}
    </Wrap>
  );
};

export default SignatureSpotsStep;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const Locked = styled.div`font-size: 0.8125rem; color: #334155; background: #F1F5F9; border-radius: 8px; padding: 8px 10px; line-height: 1.5;`;
const Hint = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const List = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Row = styled.div`border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; background: #fff;`;
const Top = styled.div`display: flex; align-items: flex-start; gap: 8px;`;
const No = styled.span<{ $flat?: boolean }>`font-size: 0.9375rem; font-weight: 700; color: #0F766E; flex-shrink: 0; line-height: 1; padding-top: ${(p) => (p.$flat ? '2px' : '24px')};`;
const RosterBody = styled.div`flex: 1; min-width: 0;`;
const RosterTitle = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const AddRosterLink = styled.button`
  align-self: flex-start; height: 32px; padding: 0 4px; border: none; background: none; color: #0F766E;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { text-decoration: underline; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Fields = styled.div`flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: flex-end;`;
const Field = styled.div<{ $grow?: boolean }>`
  display: flex; flex-direction: column; gap: 4px; min-width: 0;
  flex: ${(p) => (p.$grow ? '1 1 200px' : '0 0 auto')};
`;
const FieldLabel = styled.span`font-size: 0.75rem; font-weight: 600; color: #334155; display: inline-flex; align-items: center; gap: 6px;`;
const Optional = styled.span`font-size: 0.6875rem; font-weight: 500; color: #94A3B8;`;
const NameHint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; margin-top: 6px;`;
const LabelInput = styled.input`
  width: 100%; min-width: 0; height: 36px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
const PartyToggle = styled.div`display: inline-flex; background: #F1F5F9; border-radius: 8px; padding: 2px; flex-shrink: 0;`;
const PartyBtn = styled.button<{ $on: boolean }>`
  height: 32px; padding: 0 10px; border: none; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: 600;
  background: ${(p) => (p.$on ? '#fff' : 'transparent')}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
  box-shadow: ${(p) => (p.$on ? '0 1px 2px rgba(15,23,42,0.08)' : 'none')};
`;
const Items = styled.div`display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px;`;
const Item = styled.span`font-size: 0.6875rem; font-weight: 600; color: #0F766E; background: #F0FDFA; border-radius: 4px; padding: 2px 8px;`;
const Caps = styled.div`margin-top: 10px; display: flex; flex-direction: column; gap: 6px;`;
const CapsHint = styled.div`font-size: 0.75rem; color: #475569; line-height: 1.5;`;
const CapRow = styled.div`display: flex; align-items: center; gap: 8px;`;
const CapNo = styled.span`flex-shrink: 0; width: 40px; font-size: 0.75rem; font-weight: 600; color: #334155;`;
const CapInput = styled.input<{ $missing: boolean }>`
  flex: 1 1 auto; min-width: 0; height: 36px; padding: 0 10px; border-radius: 8px; font-size: 0.8125rem; color: #0F172A;
  border: 1px solid ${(p) => (p.$missing ? '#FCA5A5' : '#CBD5E1')};
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  @media (max-width: 640px) { height: 40px; }
`;
const Found = styled.div`border: 1px solid #99F6E4; background: #F0FDFA; border-radius: 10px; padding: 12px;`;
const FoundTitle = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const FoundBody = styled.div`font-size: 0.8125rem; color: #334155; margin-top: 4px; line-height: 1.5;`;
const SpotList = styled.ul`margin: 8px 0; padding-left: 18px; font-size: 0.8125rem; color: #0F172A;`;
const Empty = styled.div`border: 1px solid #FED7AA; background: #FFF7ED; border-radius: 10px; padding: 12px;`;
const EmptyTitle = styled.div`font-size: 0.875rem; font-weight: 700; color: #9A3412;`;
const EmptyBody = styled.div`font-size: 0.8125rem; color: #7C2D12; margin-top: 4px; line-height: 1.5;`;
const Btns = styled.div`display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px;`;
const Primary = styled.button`
  height: 36px; padding: 0 14px; border: none; border-radius: 8px; background: #0D9488; color: #fff;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const RemoveRow = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const RemoveBtn = styled.button`
  height: 32px; padding: 0 12px; border: 1px solid #FECACA; border-radius: 8px; background: #fff; color: #B91C1C;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #FEF2F2; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const RemoveHint = styled.span`font-size: 0.75rem; color: #64748B;`;
const RemoveConfirm = styled.div`border: 1px solid #FECACA; background: #FEF2F2; border-radius: 10px; padding: 12px;`;
const RemoveConfirmText = styled.div`font-size: 0.8125rem; color: #7F1D1D; line-height: 1.5;`;
const Secondary = styled.button`
  height: 36px; padding: 0 14px; border: 1px solid #CBD5E1; border-radius: 8px; background: #fff; color: #0F172A;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
`;
