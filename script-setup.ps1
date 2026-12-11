Copy-Item ".env.example" ".env"

cd back
npm ci

cd ..

cd front
npm ci

cd ..

npx playwright install chromium webkit
docker compose --profile dev up -d --build
docker compose --profile dev run --rm back-dev node seed.js


