@echo off
chcp 65001 >nul
title Financas - servidor local (feche esta janela para encerrar)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao foi encontrado.
  echo  Instale a versao LTS mais recente em https://nodejs.org e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 (
  echo.
  echo  Sua versao do Node.js e antiga. Instale a versao 24 ou mais nova em https://nodejs.org
  echo.
  pause
  exit /b 1
)

(
  node scripts\prepare.mjs
  if errorlevel 1 ( pause & exit /b 1 )
  node server/index.ts --open
  if errorlevel 1 pause
  exit /b
)
