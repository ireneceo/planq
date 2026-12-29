<?php
// PlanQ Lab 글 끝 «다음 행동» — 무료 시작 상담 신청 + 글과 맞는 PlanQ 페이지 (2026-12-29 · D138)
//   넣는 곳: WPCode(코드 스니펫) 새 PHP 스니펫 · 위치 «어디서나 실행». WPCode 에는 맨 위 여는 태그 <?php 를 빼고 붙인다.
//   ★ 켜지 않는다(보류 · D142) — 방 «Lab 글 전환·네이버 조정»(my8i7nbp)이 끝맺음 문구·표식(post_footer)을 정해 바꾼 뒤, 상담 신청 화면이 열린 뒤에 켠다. 끄면 글은 그대로고 이 칸만 사라진다.
add_filter( 'the_content', function ( $content ) {
	if ( ! is_singular( 'post' ) || ! in_the_loop() || ! is_main_query() ) {
		return $content;
	}
	$slug = get_post_field( 'post_name', get_the_ID() );
	// 2024년 이전 개인 글·책 리뷰에는 달지 않는다
	if ( get_the_date( 'Y-m-d' ) < '2026-08-01' ) {
		return $content;
	}
	// 글 → 이어 줄 PlanQ 페이지. 없는 글(지출 승인·예외 기록·필수 입력)은 상담 신청만 나온다 — PlanQ 에 없는 기능으로 잇지 않는다
	$pages = array(
		'client-document-handover'                          => array( '/features/', 'q-file', '자료를 한곳에서 관리하기' ),
		'customer-status-inquiry'                           => array( '/insights/scattered-client-requests/', '', '흩어진 고객 요청 모으기' ),
		'forwarding-requests-does-not-transfer-responsibility' => array( '/features/', 'q-task', '요청을 담당자와 마감이 있는 일로' ),
		'both-agree-completion-criteria-before-starting'    => array( '/features/', 'q-task', '확인을 받고 끝나는 업무' ),
		'rn-2026-004'                                       => array( '/features/', 'q-task', '확인을 받고 끝나는 업무' ),
		'work-order-change-record'                          => array( '/features/', 'q-talk', '대화에서 나온 결정을 기록으로' ),
		'customer-record-ownership'                         => array( '/features/', 'more', '고객 정보 관리하기' ),
		'rn-2026-001'                                       => array( '/insights/meeting-notes-to-tasks/', '', '회의에서 나온 일을 바로 업무로' ),
		'duplicate-entry-reporting'                         => array( '/insights/too-many-tools/', '', '도구를 하나로 합칠지 정하기' ),
		'what-is-operating-system'                          => array( '/service/diagnosis/', '', '업무체계 5분 자가진단' ),
		'ax-is-operating-system-design'                     => array( '/service/diagnosis/', '', '업무체계 5분 자가진단' ),
		'no-saving-rate-report'                             => array( '/service/diagnosis/', '', '업무체계 5분 자가진단' ),
		'flow-before-tools'                                 => array( '/service/', '', '업무 흐름부터 설계하기' ),
		'automation-order'                                  => array( '/service/', '', '업무 흐름부터 설계하기' ),
		'three-decisions-before-ai'                         => array( '/service/', '', '업무 흐름부터 설계하기' ),
		'rn-2026-003'                                       => array( '/service/', '', '업무 흐름부터 설계하기' ),
	);
	// 한글 주소 글은 표식에 쓸 수 없어 글 번호로 바꾼다(표식은 영문 소문자·숫자·-·_ 60자까지)
	$mark = preg_match( '/^[a-z0-9_-]{1,60}$/', $slug ) ? $slug : 'post-' . get_the_ID();
	$utm  = 'utm_source=lab&utm_medium=referral&utm_campaign=article_cta&utm_content=' . $mark;
	$html  = '<aside style="margin:48px 0 0;padding:28px 24px;border:1px solid #E2E8F0;border-radius:12px;">';
	$html .= '<p style="margin:0 0 6px;font-weight:700;">요즘 가장 자주 놓치는 일 하나만 가져오세요</p>';
	$html .= '<p style="margin:0 0 16px;">30분 동안 그 일을 PlanQ에 같이 올려 봅니다. 온라인으로 만나고, 비용은 없습니다. 안 맞으면 안 맞는다고 말씀드립니다.</p>';
	$html .= '<p style="margin:0;"><a href="' . esc_url( 'https://planq.kr/contact/?type=diagnosis-call&' . $utm ) . '" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#0D9488;color:#fff;text-decoration:none;font-weight:700;">무료 시작 상담 30분</a></p>';
	if ( isset( $pages[ $slug ] ) ) {
		list( $path, $hash, $label ) = $pages[ $slug ];
		$html .= '<p style="margin:14px 0 0;font-size:0.9em;">PlanQ에서는 이렇게 다룹니다 — <a href="' . esc_url( 'https://planq.kr' . $path . '?' . $utm . ( $hash ? '#' . $hash : '' ) ) . '">' . esc_html( $label ) . '</a></p>';
	}
	return $content . $html . '</aside>';
}, 20 );
