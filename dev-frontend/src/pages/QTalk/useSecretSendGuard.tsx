// 채팅 «보내기 전 비밀값 안내» (2026-12-17, docs/PLATFORM_SECURITY_DESIGN.md §5 ① · §6 14번 안내 부분)
//
// Irene 12-17: «채팅에서 api키나 비번 같은 거 올려도 암호화 돼? … 고객이 불안한 느낌 없게 살짝 살짝 알릴 수 없나?»
// 사실: 대화 본문은 «대화 내용» 으로 저장된다(전송 구간만 암호화 — 12-14 설계 S4). 그래서 입력이 비밀처럼 보일 때만,
//   보내기 직전에 한 번 알리고 «그대로 보내기» 를 준다. **막지 않는다**(오탐으로 일을 막으면 꺼 버린다 — 설계 §5).
//   주 버튼 «비밀값으로 보내기»(2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md) — onSecret 을 준 곳(Q talk 대화방)만. 안내방처럼 받지 않는 곳은 종전 두 버튼.
// 판정은 서버와 같은 파일 하나(dev-backend/utils/secretPatterns.js · looksSecret — 안내용으로 좁게 잡은 규칙).
// ★ 화면에는 상시 문구를 두지 않는다 — 매번 보이면 소음이고 오히려 불안하다(설계 §6 «그 정보를 넣는 그 순간»).
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import secretPatterns from '../../../../dev-backend/utils/secretPatterns.js';

/** staff=false(고객·게스트) 면 Q info 안내를 빼고 앞 문장만 — 고객은 Q info 를 못 쓴다. */
export function useSecretSendGuard(staff: boolean, onSecret?: (text: string) => void) {
  const { t } = useTranslation('qtalk');
  const [open, setOpen] = useState(false);
  const proceedRef = useRef<(() => void) | null>(null);
  const textRef = useRef('');

  /** 비밀처럼 보이면 안내를 띄우고 false, 아니면 true(그대로 보내도 된다). */
  const check = useCallback((text: string, proceed: () => void): boolean => {
    if (!secretPatterns.looksSecret(text)) return true;
    proceedRef.current = proceed;
    textRef.current = text;
    setOpen(true);
    return false;
  }, []);

  const close = useCallback(() => { proceedRef.current = null; textRef.current = ''; setOpen(false); }, []);
  const sendAsIs = useCallback(() => {
    const go = proceedRef.current;
    proceedRef.current = null;
    textRef.current = '';
    setOpen(false);
    if (go) go();
  }, []);
  const sendSecret = useCallback(() => {
    const text = textRef.current;
    proceedRef.current = null;
    textRef.current = '';
    setOpen(false);
    if (onSecret) onSecret(text);
  }, [onSecret]);

  const dialog = (
    onSecret ? (
      <ConfirmDialog
        isOpen={open}
        onClose={close}
        onConfirm={sendSecret}
        variant="info"
        title={t('secretGuard.title', '비밀번호·키처럼 보이는 내용이 있어요')}
        message={t('secretGuard.messageSecret', '대화에 적은 내용은 이 대화방 사람 모두가 볼 수 있고, 대화 내용으로 저장됩니다.\n«비밀값으로 보내기» 를 쓰면 값은 암호화해 따로 보관하고, 누를 때만 보이며 누가 열어 봤는지 기록이 남아요.')}
        confirmText={t('secretGuard.sendSecret', '비밀값으로 보내기')}
        secondaryText={t('secretGuard.sendAnyway', '그대로 보내기')}
        onSecondary={sendAsIs}
        cancelText={t('secretGuard.edit', '고치기')}
      />
    ) : (
      <ConfirmDialog
        isOpen={open}
        onClose={close}
        onConfirm={sendAsIs}
        variant="info"
        title={t('secretGuard.title', '비밀번호·키처럼 보이는 내용이 있어요')}
        message={staff
          ? t('secretGuard.messageStaff', '대화에 적은 내용은 이 대화방 사람 모두가 볼 수 있고, 대화 내용으로 저장됩니다.\n비밀번호·API 키는 Q info 의 «비밀» 칸에 두면 암호화해 따로 보관하고, 누가 열어 봤는지 기록이 남습니다.')
          : t('secretGuard.message', '대화에 적은 내용은 이 대화방 사람 모두가 볼 수 있고, 대화 내용으로 저장됩니다.')}
        confirmText={t('secretGuard.sendAnyway', '그대로 보내기')}
        cancelText={t('secretGuard.edit', '고치기')}
      />
    )
  );

  return { check, dialog };
}
