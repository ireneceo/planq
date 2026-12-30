<?php
/**
 * Plugin Name: PlanQ Lab 글 끝맺음
 * Description: 업무 글 끝에 «무료 시작 상담 30분» 안내를 한 벌로 붙입니다. 이 파일을 지우면 예전 모양으로 돌아갑니다. 글 내용은 바꾸지 않습니다.
 * Version: 1.0
 *
 * 넣는 곳: lab.planq.kr 의 wp-content/mu-plugins/planq-lab-ending.php (폴더가 없으면 만든다). 켜는 단추 없이 바로 켜진다.
 *   /start-call 이 운영에 나간 뒤에 넣는다. 그 전에는 단추가 planq.kr 홈으로 간다.
 * 정본: PlanQ 저장소 docs/marketing/lab/planq-lab-ending.php — 고칠 때는 거기부터 고친다.
 */
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** 이 글에 붙이나 — 업무 글만. 개인 글(Personal Notes: 육아·여행·책 등)에는 붙이지 않는다. */
function planq_lab_ending_applies() {
	return is_singular( 'post' ) && ! has_category( array( 'personal-notes', 'books', 'life', 'parenting', 'travel', 'investing' ), get_queried_object_id() );
}

add_filter( 'the_content', function ( $content ) {
	if ( ! planq_lab_ending_applies() || get_the_ID() !== get_queried_object_id() || ! in_the_loop() ) {
		return $content;
	}
	// 예전 글 끝 칸(il-postctx)은 이 끝맺음이 대신한다 — 안내는 글 하나에 하나
	$without_old = preg_replace( '#<aside class="il-postctx".*?</aside>#s', '', $content );
	if ( null !== $without_old ) {
		$content = $without_old;
	}
	// 글이 스스로 상담 주소를 갖고 있으면(장면 글) 또 붙이지 않는다
	if ( false !== strpos( $content, 'planq.kr/start-call' ) ) {
		return $content;
	}
	// 표식은 영문 소문자·숫자·-·_ 60자까지. 한글 주소 글은 글 번호로
	$slug = (string) get_post_field( 'post_name', get_the_ID() );
	$mark = preg_match( '/^[a-z0-9_-]{1,60}$/', $slug ) ? $slug : 'p' . get_the_ID();
	$url  = 'https://planq.kr/start-call/?utm_source=lab&utm_medium=referral&utm_campaign=post_footer&utm_content=' . $mark;

	return $content
		. '<aside class="pq-ending" aria-label="PlanQ 안내">'
		. '<p class="pq-ending__title">우리 팀 안에서 부탁이 빠지지 않게 — PlanQ</p>'
		. '<p class="pq-ending__text">요즘 가장 자주 놓치는 일 하나만 가져오세요. 30분 동안 그 일을 PlanQ에 같이 올려 봅니다. 온라인으로 만나고, 비용은 없습니다.</p>'
		. '<a class="pq-ending__button" href="' . esc_url( $url ) . '" target="_blank" rel="noopener">무료 시작 상담 30분</a>'
		. '</aside>';
}, 999 );

add_action( 'wp_head', function () {
	if ( ! planq_lab_ending_applies() ) {
		return;
	}
	// .wpp-promo = 바닥의 PlanQ 카드. 같은 안내가 두 번 나오지 않게 이 글들에서만 숨긴다
	echo '<style id="planq-lab-ending">'
		. '.wpp-promo,.il-postctx{display:none!important}'
		. '.pq-ending{margin:3rem 0 0;padding:1.75rem 1.5rem;border:1px solid #E7E4DA;border-radius:12px}'
		. '.single-post .pq-ending p{margin:0 0 .6rem;line-height:1.7;color:#4A473F;font-size:1rem;word-break:keep-all}'
		. '.single-post .pq-ending p.pq-ending__title{font-weight:700;font-size:1.125rem;color:#1F2A24}'
		. '.single-post .pq-ending a.pq-ending__button{display:inline-block;margin-top:.6rem;padding:.8rem 1.4rem;border-radius:8px;background:#2E4B3F;color:#fff;font-weight:700;text-decoration:none}'
		. '.single-post .pq-ending a.pq-ending__button:hover,.single-post .pq-ending a.pq-ending__button:focus{background:#1F3A2F;color:#fff}'
		. '</style>';
} );
