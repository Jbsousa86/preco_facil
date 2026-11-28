# Notificações push

As notificações precisam de HTTPS (ou `localhost`) e de chaves VAPID. Gere um par uma única vez com Node.js:

```powershell
node -e "const c=require('crypto');const e=c.createECDH('prime256v1');e.generateKeys();console.log('PUSH_VAPID_PUBLIC_KEY='+e.getPublicKey().toString('base64url'));console.log('PUSH_VAPID_PRIVATE_KEY='+e.getPrivateKey().toString('base64url'))"
```

Cadastre as duas variáveis impressas e `PUSH_VAPID_SUBJECT=mailto:contato@mercadolocal.com` no `.env` local e no ambiente do servidor de produção (por exemplo, nas variáveis do projeto Vercel). **Não publique nem envie a chave privada ao navegador ou ao GitHub.** Mantenha o mesmo par de chaves em todos os deploys, pois inscrições existentes dependem dele.

Com as chaves ativas, clientes que informaram o CEP e permitiram notificações recebem avisos de novos eventos da cidade e novas promoções. O admin pode enviar avisos manuais para uma cidade ou para todas, inclusive atualizações da farmácia de plantão. O botão de alertas fica no cabeçalho. O botão de instalação PWA está no rodapé; em iPhone/iPad, use Compartilhar → Adicionar à Tela de Início.
