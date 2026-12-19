// 사이드바 «빠른 이동» — 즐겨찾기 바꾸기 창(이름·아이콘·색 · 빼기) (2026-12-19 · docs/SIDEBAR_QUICKNAV_DESIGN.md §3)
//   껍데기는 StandardModal(가운데 모달 표준) — 새로 그리지 않는다.
// autosave-exempt: 이름·아이콘·색을 한 번에 [저장] 하는 창(닫을 때 반영) — 칸마다 저장하면 반쯤 바뀐 아이콘이 줄에 번쩍인다
import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import Button from '../Common/Button';
import {
  NAV_FAV_COLORS, NAV_FAV_COLOR_KEYS, NAV_FAV_EMOJIS, NAV_FAV_LABEL_MAX, cleanFavLabel, isSingleEmoji,
  type NavFavColor, type NavFavIcon, type NavFavItem,
} from '../../config/navFavorites';

export interface MenuIconChoice { key: string; label: string; icon: React.ReactNode }

interface Props {
  item: NavFavItem | null;
  /** 메뉴 이름(type=menu) — 이름 칸을 비우면 이것으로 돌아간다 */
  defaultLabel: string;
  menuIcons: MenuIconChoice[];
  onClose: () => void;
  onSave: (next: NavFavItem) => Promise<void>;
  onRemove: () => Promise<void>;
}

type IconMode = 'default' | 'menu' | 'emoji';

export default function QuickNavEditDialog({ item, defaultLabel, menuIcons, onClose, onSave, onRemove }: Props) {
  const { t } = useTranslation('layout');
  const [label, setLabel] = useState('');
  const [mode, setMode] = useState<IconMode>('default');
  const [menuKey, setMenuKey] = useState<string>('');
  const [emoji, setEmoji] = useState('');
  const [color, setColor] = useState<NavFavColor | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setLabel(item.label || '');
    const ic = item.icon;
    if (ic && 'emoji' in ic) { setMode('emoji'); setEmoji(ic.emoji); setMenuKey(''); }
    else if (ic && 'menu' in ic) { setMode('menu'); setMenuKey(ic.menu); setEmoji(''); }
    else { setMode('default'); setMenuKey(''); setEmoji(''); }
    setColor(item.color || null);
    setErr(null);
  }, [item]);

  const emojiOk = mode !== 'emoji' || isSingleEmoji(emoji);
  const nameOk = item?.type === 'menu' ? true : !!cleanFavLabel(label);
  const canSave = !!item && !busy && emojiOk && nameOk && (mode !== 'menu' || !!menuKey);

  const icon: NavFavIcon = useMemo(() => {
    if (mode === 'emoji' && isSingleEmoji(emoji)) return { emoji };
    if (mode === 'menu' && menuKey) return { menu: menuKey };
    return null;
  }, [mode, emoji, menuKey]);

  if (!item) return null;

  const save = async () => {
    if (!canSave) return;
    setBusy(true); setErr(null);
    try {
      const nextLabel = cleanFavLabel(label);
      await onSave({ ...item, label: item.type === 'menu' && (!nextLabel || nextLabel === defaultLabel) ? null : nextLabel, icon, color });
      onClose();
    } catch { setErr(t('nav.fav.saveFailed', '저장하지 못했어요. 다시 해 주세요') as string); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setErr(null);
    try { await onRemove(); onClose(); } catch { setErr(t('nav.fav.saveFailed', '저장하지 못했어요. 다시 해 주세요') as string); }
    finally { setBusy(false); }
  };

  return (
    <StandardModal open={!!item} onClose={onClose} title={t('nav.fav.dialogTitle', '즐겨찾기 바꾸기') as string} size="sm"
      footer={(
        <>
          <Button variant="danger" onClick={remove} disabled={busy} data-testid="quicknav-edit-remove">{t('nav.fav.unpin', '즐겨찾기에서 빼기')}</Button>
          <Spacer />
          <Button variant="secondary" onClick={onClose} disabled={busy}>{t('nav.fav.cancel', '취소')}</Button>
          <Button variant="primary" onClick={save} disabled={!canSave} data-testid="quicknav-edit-save">{t('nav.fav.save', '저장')}</Button>
        </>
      )}>
      <Field>
        <FieldLabel htmlFor="quicknav-name">{t('nav.fav.name', '이름')}</FieldLabel>
        <Input id="quicknav-name" data-testid="quicknav-edit-name" value={label} maxLength={NAV_FAV_LABEL_MAX}
          placeholder={defaultLabel} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field>
        <FieldLabel as="div">{t('nav.fav.icon', '아이콘')}</FieldLabel>
        <ChoiceRow>
          <Choice type="button" $on={mode === 'default'} onClick={() => setMode('default')} data-testid="quicknav-icon-default">
            {t('nav.fav.iconDefault', '기본')}
          </Choice>
        </ChoiceRow>
        <SubLabel>{t('nav.fav.iconMenu', '메뉴 아이콘')}</SubLabel>
        <Grid>
          {menuIcons.map((m) => (
            <IconCell key={m.key} type="button" $on={mode === 'menu' && menuKey === m.key} title={m.label} aria-label={m.label}
              onClick={() => { setMode('menu'); setMenuKey(m.key); }}>{m.icon}</IconCell>
          ))}
        </Grid>
        <SubLabel>{t('nav.fav.iconEmoji', '이모지')}</SubLabel>
        <Grid>
          {NAV_FAV_EMOJIS.map((e) => (
            <IconCell key={e} type="button" $on={mode === 'emoji' && emoji === e} aria-label={e}
              onClick={() => { setMode('emoji'); setEmoji(e); }}><EmojiGlyph>{e}</EmojiGlyph></IconCell>
          ))}
          <EmojiInput data-testid="quicknav-emoji-input" value={mode === 'emoji' && !NAV_FAV_EMOJIS.includes(emoji) ? emoji : ''}
            placeholder={t('nav.fav.emojiOwn', '직접') as string} aria-label={t('nav.fav.emojiOwn', '직접') as string}
            onChange={(e) => { setMode('emoji'); setEmoji(e.target.value.trim()); }} $bad={mode === 'emoji' && !!emoji && !emojiOk} />
        </Grid>
        {mode === 'emoji' && !!emoji && !emojiOk && <Hint role="alert">{t('nav.fav.emojiOne', '이모지 한 개만 넣을 수 있어요')}</Hint>}
      </Field>
      <Field>
        <FieldLabel as="div">{t('nav.fav.color', '색')}</FieldLabel>
        <ChoiceRow>
          <Choice type="button" $on={color === null} onClick={() => setColor(null)}>{t('nav.fav.iconDefault', '기본')}</Choice>
          {NAV_FAV_COLOR_KEYS.map((c) => (
            <Swatch key={c} type="button" $c={NAV_FAV_COLORS[c]} $on={color === c} onClick={() => setColor(c)}
              aria-label={t(`nav.fav.colors.${c}`, c) as string} data-testid={`quicknav-color-${c}`} />
          ))}
        </ChoiceRow>
      </Field>
      {err && <Hint role="alert">{err}</Hint>}
    </StandardModal>
  );
}

const Spacer = styled.span`flex: 1;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const FieldLabel = styled.label`font-size: 0.8125rem; font-weight: 600; color: #334155;`;
const SubLabel = styled.div`font-size: 0.75rem; color: #64748B; margin-top: 4px;`;
const Input = styled.input`
  height: 36px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.875rem;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const ChoiceRow = styled.div`display: flex; flex-wrap: wrap; gap: 6px; align-items: center;`;
const Choice = styled.button<{ $on: boolean }>`
  height: 32px; padding: 0 12px; border-radius: 8px; font-size: 0.8125rem; cursor: pointer;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#fff')};
  color: ${(p) => (p.$on ? '#0F766E' : '#334155')}; font-weight: ${(p) => (p.$on ? 600 : 500)};
`;
const Grid = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const IconCell = styled.button<{ $on: boolean }>`
  width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center;
  border-radius: 8px; cursor: pointer; color: #334155;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#fff')};
  &:hover { border-color: #5EEAD4; }
`;
const EmojiGlyph = styled.span`font-size: 1.125rem; line-height: 1;`;
const EmojiInput = styled.input<{ $bad: boolean }>`
  width: 64px; height: 36px; padding: 0 8px; border-radius: 8px; font-size: 0.875rem; text-align: center;
  border: 1px solid ${(p) => (p.$bad ? '#F43F5E' : '#E2E8F0')};
  &:focus { outline: none; border-color: #14B8A6; }
`;
const Swatch = styled.button<{ $c: string; $on: boolean }>`
  width: 32px; height: 32px; border-radius: 50%; cursor: pointer; background: ${(p) => p.$c};
  border: 2px solid ${(p) => (p.$on ? '#0F766E' : '#E2E8F0')};
  box-shadow: ${(p) => (p.$on ? '0 0 0 2px #fff inset' : 'none')};
`;
const Hint = styled.div`font-size: 0.75rem; color: #E11D48;`;
