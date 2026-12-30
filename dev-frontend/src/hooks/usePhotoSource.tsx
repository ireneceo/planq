// 파일 고르기 버튼에 «사진 찍기» 를 붙인다 — 안드로이드 앱에서만 (2026-12-30)
//   아이폰·폰 브라우저는 파일 고르기를 누르면 OS 가 «사진 찍기» 를 같이 보여 준다. 안드로이드 앱만 그 목록에 카메라가 없어
//   명함·사업자등록증·Cue 질문에서 찍을 길이 없었다. 그 밖의 기기는 종전 그대로 바로 연다(한 번 더 누르게 하지 않는다).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../components/Common/StandardModal';
import { nativePlatform } from '../services/native';
import { canTakePhoto, useDevicePick } from './useDevicePick';

/** openFiles = 그 버튼이 원래 하던 일(자기 입력칸 열기). node 는 버튼 옆에 그린다. */
export function usePhotoSource({ title, openFiles, onFiles }: { title: string; openFiles: () => void; onFiles: (files: File[]) => void }) {
  const { t } = useTranslation('common');
  const [asking, setAsking] = useState(false);
  const pick = useDevicePick({ onFiles });
  const open = () => { if (nativePlatform() === 'android' && canTakePhoto()) setAsking(true); else openFiles(); };
  const node: React.ReactNode = (
    <>
      {pick.inputs}
      <StandardModal open={asking} onClose={() => setAsking(false)} title={title} size="sm">
        <Row>
          <Btn type="button" data-testid="photo-source-camera" onClick={() => { pick.openCamera(); setAsking(false); }}>{t('attach.takePhoto', '사진 찍기') as string}</Btn>
          <Btn type="button" data-testid="photo-source-files" onClick={() => { openFiles(); setAsking(false); }}>{t('attach.choosePhotosFiles', '사진·파일 고르기') as string}</Btn>
        </Row>
      </StandardModal>
    </>
  );
  return { open, node };
}

const Row = styled.div`display: flex; gap: 8px;`;
const Btn = styled.button`
  flex: 1 1 0; min-width: 0; min-height: 48px; padding: 6px 10px;
  background: #FFFFFF; color: #334155; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.875rem; font-weight: 600; line-height: 1.25; cursor: pointer; touch-action: manipulation;
  &:active { background: #F0FDFA; border-color: #14B8A6; }
`;
