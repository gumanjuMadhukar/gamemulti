import { ReactNode, useState } from 'react';
import { api, useLoad } from './api';
import { Field, FieldInput, LoadState, Panel, useToast, Values } from './ui';

type Secret = { set: boolean; hint: string; unreadable: boolean };
type Settings = Record<string, string | Secret>;
type Data = { settings: Settings; encryptionReady: boolean };
type Entry = Field & { secret?: boolean };
const MODES = [['test', 'Test (no real money)'], ['live', 'Live']] as const;

export function Connections() {
  const { data, error, loading, reload } = useLoad<Data>('settings.php');
  const site = String(data?.settings.site_url || '');
  return (
    <>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && <>
        {!data.encryptionReady && <p className="mgr-note bad" role="alert">Keys cannot be saved yet. Add <code>putenv('EMPIRE_APP_KEY=…')</code> with a long random text to <code>api/config.local.php</code> on the server.</p>}
        <div className="mgr-grid">
          <Group data={data} onSaved={reload} title="Website" fields={[{ name: 'site_url', label: 'Address of the game', help: 'Payment gateways send players back here.' }]} />
          <Group data={data} onSaved={reload} title="eSewa" help="From your eSewa merchant account: the product (merchant) code and the secret key for ePay v2." fields={[
            { name: 'esewa_enabled', label: 'Offer eSewa to players', type: 'checkbox' }, { name: 'esewa_mode', label: 'Mode', type: 'select', options: MODES }, { name: 'esewa_product_code', label: 'Product code' }, { name: 'esewa_secret', label: 'Secret key', secret: true }]} />
          <Group data={data} onSaved={reload} title="Khalti" help="The live secret key is at admin.khalti.com, the test key at develop-admin.khalti.com." fields={[
            { name: 'khalti_enabled', label: 'Offer Khalti to players', type: 'checkbox' }, { name: 'khalti_mode', label: 'Mode', type: 'select', options: MODES }, { name: 'khalti_secret', label: 'Secret key', secret: true }]} />
          <Group data={data} onSaved={reload} title="Cards (Stripe)" help={<>For players outside Nepal. Stripe does not open accounts for businesses in every country, so check yours first. In Stripe, add the webhook <code>{site}/api/payments.php?action=stripe_webhook</code> for the <code>checkout.session</code> events.</>} fields={[
            { name: 'stripe_enabled', label: 'Offer card payments', type: 'checkbox' }, { name: 'stripe_secret', label: 'Secret key', secret: true, help: 'A key with _test_ in it takes no real money.' }, { name: 'stripe_webhook_secret', label: 'Webhook signing secret', secret: true }]} />
          <Group data={data} onSaved={reload} title="Bank or QR transfer" help="Players send the money themselves and enter the reference. You approve each one under Payments." fields={[
            { name: 'manual_enabled', label: 'Offer bank transfer', type: 'checkbox' }, { name: 'manual_instructions', label: 'Instructions for players', type: 'textarea', help: 'Account name, number and bank, or the wallet ID.' }]} />
          <Group data={data} onSaved={reload} title="cPanel" help="Shows your account’s usage and site log, and can start backups. Create the token in cPanel → Security → Manage API Tokens." fields={[
            { name: 'cpanel_url', label: 'Address' }, { name: 'cpanel_user', label: 'Username' }, { name: 'cpanel_token', label: 'API token', secret: true }]} />
          <Group data={data} onSaved={reload} title="GitHub deploys" help="Deploy history works without a token. To deploy or go back from here, add a fine-grained token for this repository only, with Actions set to read and write." fields={[
            { name: 'github_repo', label: 'Repository' }, { name: 'github_token', label: 'Token', secret: true }]} />
          <Group data={data} onSaved={reload} title="Multiplayer server" help={<>Start <code>server.mjs</code> with the environment variable <code>EMPIRE_WS_ADMIN_KEY</code> (16 or more characters) and enter the same key here.</>} fields={[
            { name: 'game_server_url', label: 'Address', help: 'With https://, for example https://play.example.com' }, { name: 'game_server_key', label: 'Key', secret: true }]} />
          <Panel title="Scheduled job">
            <p className="mgr-note">In cPanel → Cron Jobs, run this every 10 minutes. It credits players who closed the page before returning from a payment.</p>
            <pre className="mgr-log">php /home/emperor/{site.replace(/^https?:\/\//, '')}/api/cron.php</pre>
          </Panel>
        </div>
      </>}
    </>
  );
}

function Group({ data, title, help, fields, onSaved }: { data: Data; title: string; help?: ReactNode; fields: Entry[]; onSaved: () => void }) {
  const toast = useToast();
  const [edits, setEdits] = useState<Values>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: string | boolean) => setEdits((p) => ({ ...p, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('settings.php', { settings: edits });
      setEdits({});
      toast(`${title} saved.`);
      onSaved();
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <Panel title={title}>
      <form className="mgr-form" onSubmit={save}>
        {help && <p className="mgr-note">{help}</p>}
        {fields.map((f) => {
          const cur = data.settings[f.name];
          if (!f.secret) return <FieldInput key={f.name} f={f} value={edits[f.name] ?? (f.type === 'checkbox' ? cur === '1' : String(cur))} onChange={(v) => set(f.name, v)} />;
          const s = cur as Secret;
          const removing = edits[f.name] === '';
          return (
            <div key={f.name} className="mgr-secret">
              <label className="mgr-field"><span>{f.label}</span>
                <input type="password" autoComplete="new-password" placeholder={s.unreadable ? 'Saved with a different EMPIRE_APP_KEY. Enter it again.' : s.set ? `Saved (${s.hint})` : 'Not set'} value={String(edits[f.name] ?? '')}
                  onChange={(e) => (e.target.value ? set(f.name, e.target.value) : setEdits(({ [f.name]: _drop, ...rest }) => rest))} />
                {f.help && <small>{f.help}</small>}
              </label>
              {s.set && edits[f.name] === undefined && <button type="button" onClick={() => set(f.name, '')}>Remove</button>}
              {removing && <span className="mgr-note">Removed when you save</span>}
            </div>
          );
        })}
        {error && <p className="mgr-note bad" role="alert">{error}</p>}
        <footer><button type="submit" className="primary" disabled={busy || !Object.keys(edits).length}>{busy ? 'Saving…' : 'Save'}</button></footer>
      </form>
    </Panel>
  );
}
