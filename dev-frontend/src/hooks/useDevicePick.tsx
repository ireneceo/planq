// 기기에서 바로 고르기 — 폰·태블릿에서 «사진 찍기»·«사진·영상 고르기»·«파일» 을 한 번에 연다 (2026-12-23)
//   Irene: «모바일에서 바로 사진찍으려는데 파일첨부 누르고 또 눌러야 해서 불편하다»
//
//   ★ 카메라 입력칸은 accept 가 정확히 `image/*` 하나 + capture 여야 한다 — 안드로이드 앱(Capacitor onShowFileChooser)은
//     목록에 `image/*` 가 그대로 있고 capture 가 있을 때만 카메라를 연다. 확장자를 섞지 말 것.
//   ★ open…() 은 누른 그 순간 바로 부른다(앞에 await 금지) — 브라우저가 «사람이 눌렀다» 로 보지 않으면 창을 막는다.
//   ★ inputs 는 메뉴 밖에 그린다 — 메뉴는 누르면 사라져서 안에 두면 고른 파일을 받을 칸이 없어진다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isTouchPrimary } from '../utils/device';
import { isNativeApp, nativeCanOpenCamera } from '../services/native';

/** 끌어놓기 대신 누르는 버튼을 보일 기기인가(폰·태블릿·폰 앱). */
export const isTouchAttach = (): boolean => isTouchPrimary() || isNativeApp();
/** «사진 찍기» 를 보여도 되는가 — 옛 안드로이드 앱은 카메라 대신 파일 고르기가 떠서 숨긴다. */
export const canTakePhoto = (): boolean => isTouchAttach() && nativeCanOpenCamera();

const pad = (n: number) => String(n).padStart(2, '0');
/** 찍은 사진 이름 — 아이폰은 늘 «image.jpg» 로 와서 여러 장이 구별되지 않는다. 기기 현지 시각. */
function namePhoto(f: File): File {
  const d = new Date();
  const ext = f.name.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] || `.${(f.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}`;
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return new File([f], `photo-${stamp}${ext.toLowerCase()}`, { type: f.type, lastModified: f.lastModified });
}

// 취소를 알려 주지 않는 옛 브라우저에서 표식이 영영 남지 않게 하는 끝 시각
const GUARD_MAX_MS = 5 * 60 * 1000;

export function useDevicePick({ onFiles, accept }: { onFiles: (files: File[]) => void; accept?: string }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  // 카메라가 떠 있는 동안 이 화면은 «안 보임» 이다 — 그때 새 버전이 감지되면 새로고침돼 찍은 사진이 사라진다.
  //   utils/reloadSafety 가 읽는 편집 중 표식을 고르는 동안만 세운다.
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    if (!picking) return undefined;
    const id = window.setTimeout(() => setPicking(false), GUARD_MAX_MS);
    return () => window.clearTimeout(id);
  }, [picking]);

  const open = (ref: React.RefObject<HTMLInputElement | null>) => {
    const el = ref.current;
    if (!el) return;
    setPicking(true);
    // React 는 input 의 cancel 을 전하지 않는다 — 직접 듣는다. 칸이 나중에 그려지는 곳(접힌 첨부 칸)이 있어 여는 때마다 단다.
    el.addEventListener('cancel', () => setPicking(false), { once: true });
    el.click();
  };
  const openCamera = useCallback(() => open(cameraRef), []);
  const openPhotos = useCallback(() => open(photosRef), []);
  const openFiles = useCallback(() => open(filesRef), []);

  const take = (e: React.ChangeEvent<HTMLInputElement>, camera = false) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';   // 같은 파일을 다시 골라도 동작하게
    setPicking(false);
    if (files.length) onFiles(camera ? files.map(namePhoto) : files);
  };

  const inputs = (
    <>
      <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" data-testid="device-camera-input" onChange={(e) => take(e, true)} />
      <input ref={photosRef} type="file" hidden multiple accept="image/*,video/*" data-testid="device-photos-input" onChange={(e) => take(e)} />
      <input ref={filesRef} type="file" hidden multiple accept={accept} data-testid="device-files-input" onChange={(e) => take(e)} />
      {picking && <span hidden data-editing-active="1" />}
    </>
  );
  return { openCamera, openPhotos, openFiles, inputs };
}
