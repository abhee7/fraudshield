# Starts the FraudShield model API (port 8000) and the React frontend (port 5173).
# Run from the project root:  ./start.ps1   (train first: python ml/train.py)
$root = $PSScriptRoot
$py = Join-Path $root ".venv\Scripts\python.exe"

if (-not (Test-Path (Join-Path $root "artifacts\model.joblib"))) {
    Write-Host "No trained model found. Run: $py ml\train.py" -ForegroundColor Yellow
    exit 1
}

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; & '$py' -m uvicorn api.main:app --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"
Write-Host "API:       http://127.0.0.1:8000/docs"
Write-Host "Frontend:  http://localhost:5173"
