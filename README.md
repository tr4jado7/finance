# Finanças

**Controle financeiro pessoal completo que roda no seu computador.** Sem cadastro, sem nuvem, sem anúncios e sem
assinatura: seus dados ficam num arquivo na sua máquina e não vão para ninguém, nem para o autor do app.

Feito para a vida financeira brasileira: Pix, compras parceladas, fatura com fechamento e vencimento, Open Finance e
Imposto de Renda. Gratuito e de código aberto (licença MIT). Windows, Mac e Linux.

![Dashboard](docs/screenshots/dashboard.png)

## Por que usar

- **Privacidade de verdade.** Nada de criar conta ou entregar seus dados a uma empresa. O app só funciona no seu
  computador, funciona offline e tem senha opcional.
- **Cartão de crédito do jeito certo.** Cada compra cai na fatura certa (fechamento e vencimento de cada cartão),
  parcelas são distribuídas nas faturas seguintes e você vê o limite livre, a fatura atual e os compromissos futuros.
- **Menos digitação.** Importe extratos e faturas ou conecte seus bancos via Open Finance. As transações chegam com nome
  limpo ("iFood", "Uber") e categoria sugerida automaticamente, sem IA e sem enviar nada para fora.
- **Uma visão só.** Contas, cartões, investimentos, metas e até o rascunho do Imposto de Renda no mesmo lugar.

## O que ele faz

| | |
|---|---|
| **Contas e cartões** | Saldos, transferências, compras no débito e no crédito, estornos, lançamentos agendados. |
| **Faturas** | Fatura por mês de vencimento, parcelas, status (aberta, fechada, paga, vencida), pagamento parcial. |
| **Importação** | Extrato CSV, fatura em PDF (Inter lido no próprio app; outros bancos pelo assistente de IA, se você quiser) e Open Finance via [Meu Pluggy](https://meu.pluggy.ai) (gratuito para uso pessoal). Nada duplica. |
| **Categorização automática** | Regras suas, histórico, código da loja e palavras-chave. Revisão em lote, agrupada por estabelecimento. |
| **Orçamentos e metas** | Limite por categoria e metas com quanto guardar por mês para chegar lá. |
| **Recorrências** | Salário, aluguel e assinaturas lançados na data certa. O app também **detecta assinaturas** no seu histórico. |
| **A receber** | Pagou algo para alguém? Veja quem te deve, sugira os Pix recebidos como pagamento e copie a cobrança pronta. |
| **Investimentos** | Carteira, preço médio, proventos e comparação com CDI, IPCA e Ibovespa (cotações automáticas opcionais). |
| **Imposto de Renda** | Rendimentos, deduções, bens e direitos, ganho de capital e apuração estimada, a partir dos seus próprios dados. |
| **Relatórios** | Receitas × despesas, evolução patrimonial, gastos por categoria, débito × crédito. Exporta CSV. |
| **Assistente (opcional)** | Chat sobre suas finanças com o modelo de IA que você escolher, usando a sua chave do OpenRouter (há modelos gratuitos). Só lê seus dados se você permitir. |

## Telas

| Faturas | Relatórios |
|---|---|
| ![Faturas](docs/screenshots/invoices.png) | ![Relatórios](docs/screenshots/reports.png) |
| **Recorrências** | **Metas** |
| ![Recorrências](docs/screenshots/recurring.png) | ![Metas](docs/screenshots/goals.png) |

*Capturas feitas com os dados de demonstração que vêm no app.*

## Instalação

1. Instale o **Node.js 24 ou mais novo** (versão LTS) em <https://nodejs.org>.
2. Baixe o app: nesta página, botão verde **Code → Download ZIP**. Descompacte num lugar fixo
   (ex.: `Documentos\financas`); não rode de dentro do .zip.
3. Abra:
   - **Windows:** dois cliques em `start.bat`.
   - **Mac:** botão direito em `start.command` → *Abrir* (só na primeira vez).
   - **Linux:** `./start.command` no terminal.

   Na primeira vez ele instala o que precisa e prepara a interface (precisa de internet e leva alguns minutos).
4. O navegador abre sozinho em `http://localhost:3737`, com **dados de demonstração** para você explorar.
   Para começar com os seus: **Configurações → Dados de demonstração → Limpar**.

**Atualizações são automáticas:** ao abrir, o app baixa e instala a versão nova, se houver, sem tocar nos seus dados
(dá para desligar em Configurações). Passo a passo para quem não é da área
no [`LEIA-ME.txt`](LEIA-ME.txt); tudo sobre o uso no **[Manual](docs/MANUAL.md)**.

## Privacidade

- Seus dados ficam em `data/finance.db`, no seu computador. O app só aceita conexões da própria máquina.
- Sem analytics, sem rastreamento, sem conta.
- Ao abrir, o app consulta o GitHub para ver se há versão nova (um download comum, sem nenhum dado seu). Dá para desligar.
- Só saem dados do computador se **você ligar** um destes recursos opcionais, e somente o necessário:
  - **Open Finance (Meu Pluggy):** o app busca suas transações na Pluggy com as suas credenciais. Nunca pede senha de banco.
  - **Cotações de investimentos:** envia só os códigos dos ativos (ex.: PETR4), nunca valores ou quantidades.
  - **Assistente:** envia suas perguntas ao provedor de IA; seus dados financeiros só vão junto se você ativar essa opção.
- Backup completo em um arquivo `.json`, quando você quiser. Senhas e chaves nunca entram no backup.

## Perguntas frequentes

**Funciona com o meu banco?** Lançamentos manuais funcionam com qualquer banco. Para importar automaticamente, use o
Open Finance via Meu Pluggy (os principais bancos brasileiros) ou o extrato em CSV. A fatura em PDF do Inter é lida no próprio app; a de outros bancos pode ser lida pelo assistente de IA (você confirma antes de enviar).

**Preciso saber programar?** Não. É instalar o Node.js e dar dois cliques no `start`.

**Funciona no celular?** Não. Por segurança, o app só abre no computador onde está instalado.

**E se eu perder o computador?** Os dados só existem na sua máquina. Faça backup (**Configurações → Backup**) e guarde
o arquivo em outro lugar; o app avisa quando o último backup tiver mais de 7 dias.

**Quanto custa?** Nada. O Meu Pluggy é gratuito para uso pessoal. O assistente também pode ser gratuito: use o modelo
`openrouter/free` (ou um terminado em `:free`), com limite de perguntas por dia. Só os modelos pagos do OpenRouter têm
custo, cobrado na sua conta.

## Para desenvolvedores

Stack: Node 24+ (SQLite nativo `node:sqlite`, TypeScript executado direto pelo Node), Express, Zod,
React 19, Vite, Tailwind CSS 4, Recharts, Lucide, TanStack Query.

```
shared/                cálculos puros (faturas, parcelas, saldos, categorização, recorrências, IRPF) + testes
server/
  index.ts             servidor HTTP (localhost), segurança, arquivos estáticos
  db.ts                conexão SQLite, migrations, transações
  migrations/*.sql     esquema do banco (uma migration nova por mudança)
  ledger.ts            regras de gravação de transações, recorrências, importação
  routes.ts            API REST
  validation.ts        validação (Zod)
  backup.ts            exportação/restauração completa
  seed.ts              categorias padrão e dados de demonstração
  auth.ts              senha local opcional
  integrations/        Meu Pluggy (Open Finance) e cotações
src/
  index.html           página de entrada da interface (Vite, com root em src/)
  pages/               telas
  components/          design system (ui.tsx), layout, modal de transação, gráficos
  lib/                 API, formatação, período, dados derivados (ledger.ts)
scripts/
  prepare.mjs         chamado pelos iniciadores: atualização automática + npm install / build quando os arquivos mudam
  bundle.mjs           npm run bundle: .zip do último commit, sem a pasta data/
docs/                  manual e capturas de tela
```

Comandos:

- `npm run dev:server` e `npm run dev:web` (em dois terminais) — desenvolvimento com recarga automática (http://localhost:5173)
- `npm test` — testes de cálculo e de integração com banco temporário
- `npm run typecheck` — checagem de tipos
- `npm run build` — gera a interface em `dist/`

Variáveis opcionais: `PORT` (padrão 3737) e `FINANCE_DATA_DIR` (pasta dos dados).

**Lançar uma versão:** aumente `version` no `package.json` e faça push na `main`. Cada instalação compara a própria versão com
a do `package.json` da `main` no GitHub e, se for menor, baixa o código da `main` na próxima abertura. Instalações com pasta
`.git` (desenvolvimento) nunca se atualizam sozinhas. Mudança no banco: crie uma migration nova (`002_...sql`), nunca edite as já lançadas.

Regras de cálculo (débito × crédito, faturas, estornos) estão no [Manual](docs/MANUAL.md#como-o-app-calcula-regras-contábeis).
Sugestões e correções são bem-vindas por issue ou pull request.

## Licença

[MIT](LICENSE) — use, modifique e distribua à vontade, mantendo o aviso de autoria.
