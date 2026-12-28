<p align="center"><img src="assets/logo.svg" alt="IncidentDeck" width="420"></p>

<p align="center"><b>De centenas de alertas aos poucos incidentes que importam, e o que dizer aos clientes enquanto isso.</b><br>Um console de resposta a incidentes para times de suporte técnico e operações.</p>

<h3 align="center"><a href="https://timtou15.github.io/incident-deck/">Demo ao vivo</a> · <a href="README.md">English</a></h3>

<p align="center"><img src="docs/demo.pt-BR.gif" alt="Passo a passo: a cidade de serviços, um grupo de alertas, um passo arriscado recusado, uma mensagem bloqueada, o laboratório e um pós-mortem gerado" width="900"></p>

> **Todos os dados são fictícios.** Empresa, serviços, pessoas e incidentes vêm de um gerador aleatório com semente.

## O problema

Quando algo quebra, todas as camadas reclamam ao mesmo tempo. Um banco de dados lento pode disparar oitenta alertas em meia hora. O suporte precisa descobrir o que quebrou de verdade, qual a gravidade, quem corrige e o que dizer aos clientes que já estão escrevendo.

O IncidentDeck cobre essa primeira hora, e o aprendizado depois dela.

## O que ele faz

| Tela | O que dá para fazer |
|---|---|
| **Painel** | Ler a situação em uma frase. A cidade mostra cada serviço: o bloco afundado está fora do ar e a onda alcança quem depende dele. Tempos de resposta contra a meta e contra os 30 dias anteriores. |
| **Triagem** | Ver como os alertas viram poucos grupos, por que cada alerta está no grupo e qual serviço é a origem provável. Declarar, unir ou descartar. |
| **Incidente** | Aceitar, seguir o runbook, registrar causa e mitigação. Três relógios correm: aceite, próxima atualização pública e resolução. |
| **Mensagens públicas** | Escrever ao cliente com um verificador que bloqueia nomes internos e culpa, e alerta sobre promessas. Responder todos os chamados com uma macro. |
| **Página de status** | Ler como o cliente lê, com 90 dias de disponibilidade. |
| **Serviços** | SLO, orçamento de erro e o que cada serviço pode derrubar. |
| **Pós-mortem** | Gerado a partir do registro, sem citar pessoas. Copie ou baixe em Markdown. |
| **Laboratório** | Mudar as regras de agrupamento e repassar sete dias. Ele avisa quando "mais silencioso" significa perder falhas reais. |
| **Linha de comando** | Em todas as páginas: `ack 2292`, `blast payments-db`, `postmortem generate INC-2290 --format=markdown`. |

Controles: passos arriscados do runbook precisam de um comandante do incidente, reduzir a severidade exige um motivo, e toda ação vai para uma trilha de auditoria com exportação em CSV.

## Telas

![Painel](docs/screenshots/deck.png)

| Pós-mortem, tema claro | Linha de comando |
|---|---|
| ![Pós-mortem](docs/screenshots/postmortem.png) | ![Terminal](docs/screenshots/terminal.png) |

## Como foi feito

- **JavaScript puro em módulos.** Sem framework, sem build, nada para instalar.
- **Regras como funções puras** em `src/engine/`, explicadas em [docs/INCIDENT_RULES.md](docs/INCIDENT_RULES.md) (em inglês).
- **Testado:** 59 testes unitários, uma verificação de traduções e HTML inseguro, e um teste no navegador que visita todas as telas nos dois idiomas, dois temas e duas larguras, e depois leva um incidente do alerta ao pós-mortem.
- **Seguro:** política de conteúdo rígida, só nós de texto, nenhuma requisição a terceiros, CSV protegido.
- **Para todos:** inglês e português, escuro e claro, teclado, movimento reduzido, contraste AA, celular a partir de 375 px.
- **Visual próprio:** [docs/DESIGN.md](docs/DESIGN.md) e um [design system vivo](https://timtou15.github.io/incident-deck/design-system.html).

```bash
git clone https://github.com/timtou15/incident-deck.git
cd incident-deck
npm start        # http://localhost:5175, Node.js 22 ou mais novo
npm test
```

O tour de três minutos está em **[Sobre](https://timtou15.github.io/incident-deck/#/about)**.

## Autor

**Luiz Carlos Gomes Cabral**, engenheiro de computação em São Paulo, com experiência em operações de Trust & Safety. [LinkedIn](https://www.linkedin.com/in/luiz-carlos-g-431472240)

Licença MIT. Fontes: Archivo e JetBrains Mono, SIL Open Font License.
