#!/bin/bash
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo
  echo " Node.js não foi encontrado."
  echo " Instale a versão LTS mais recente em https://nodejs.org e abra este arquivo de novo."
  read -r -p " Pressione Enter para fechar..."
  exit 1
fi
if ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"; then
  echo
  echo " Sua versão do Node.js é antiga. Instale a versão 24 ou mais nova em https://nodejs.org"
  read -r -p " Pressione Enter para fechar..."
  exit 1
fi

{
  node scripts/prepare.mjs || { read -r -p " Pressione Enter para fechar..."; exit 1; }
  node server/index.ts --open || read -r -p " Pressione Enter para fechar..."
  exit
}
