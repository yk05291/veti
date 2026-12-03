#!/bin/sh
# 웹 앱 파일(상위 폴더)을 mobile/www 로 복사합니다. 웹 소스는 건드리지 않아요.
set -e
cd "$(dirname "$0")"
rm -rf www && mkdir www
cp ../index.html ../report.html ../manifest.json ../sw.js www/
for f in ../*.js; do cp "$f" www/; done
cp ../*.css www/
cp -R ../assets ../icons ../i18n www/
echo "웹 파일을 www/ 에 복사했어요."
