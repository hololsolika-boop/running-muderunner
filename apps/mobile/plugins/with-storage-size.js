const { withGradleProperties } = require('expo/config-plugins');

/** 안드로이드 AsyncStorage는 기본 6MB까지만 저장돼서, 러닝이 쌓이면 저장이 실패한다. 200MB로 늘린다 (새 APK부터) */
module.exports = (config) => withGradleProperties(config, (c) => {
  const key = 'AsyncStorage_db_size_in_MB';
  c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === key));
  c.modResults.push({ type: 'property', key, value: '200' });
  return c;
});
