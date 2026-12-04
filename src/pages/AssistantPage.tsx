import { Bot, Settings } from 'lucide-react';
import { Link } from 'react-router';
import { Card, PageHeader } from '../components/ui.tsx';
import { ChatView, ClearChatButton, useSharesData } from '../components/Assistant.tsx';

export default function AssistantPage() {
  const shares = useSharesData();
  return (
    <div className="flex h-[calc(100dvh-8rem)] flex-col gap-4">
      <PageHeader title="Assistente" subtitle={shares
        ? 'Via OpenRouter. Ele lê um resumo dos seus dados financeiros a cada pergunta (dá para desligar em Configurações).'
        : 'Só conversa, via OpenRouter. Ele não vê suas contas, transações nem saldos: vai apenas o que você escrever aqui.'} />
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-6 py-3">
          <Bot className="size-4 text-accent" />
          <p className="flex-1 text-sm font-semibold">Conversa</p>
          <ClearChatButton />
          <Link to="/configuracoes#assistente" aria-label="Configurar assistente" title="Chave e modelo"
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-fg"><Settings className="size-4" /></Link>
        </div>
        <ChatView large />
      </Card>
    </div>
  );
}
