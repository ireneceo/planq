// 어댑터 묶음 — provider → 어댑터. 새 채널은 같은 모양으로 한 파일 더하고 여기 한 줄.
module.exports = {
  threads: require('./threads'),
  instagram: require('./instagram'),
  facebook: require('./facebook'),
  linkedin: require('./linkedin'),
  youtube: require('./youtube'),
};
