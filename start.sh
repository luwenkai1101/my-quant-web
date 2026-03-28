#!/bin/bash

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$PROJECT_DIR/python_backend"
VENV="$PROJECT_DIR/.venv/bin/activate"
LOG_DIR="$PROJECT_DIR/.logs"

mkdir -p "$LOG_DIR"

# Kill any existing instances
pkill -f "uvicorn main:app" 2>/dev/null
pkill -f "next dev" 2>/dev/null
sleep 1

echo "启动后端服务..."
source "$VENV" && uvicorn main:app --host 127.0.0.1 --port 8000 \
  --app-dir "$BACKEND_DIR" > "$LOG_DIR/backend.log" 2>&1 &
BACKEND_PID=$!

echo "启动前端服务..."
npm --prefix "$PROJECT_DIR" run dev > "$LOG_DIR/frontend.log" 2>&1 &
FRONTEND_PID=$!

echo "后端 PID: $BACKEND_PID"
echo "前端 PID: $FRONTEND_PID"
echo ""
echo "服务已启动，请访问 http://127.0.0.1:3000"
echo "日志目录: $LOG_DIR"
echo ""
echo "按 Ctrl+C 关闭所有服务..."

trap "echo '正在关闭...'; kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit 0" INT TERM

wait
