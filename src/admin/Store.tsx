import { useState } from 'react';
import { StoreItemDef } from '../types';
import { api, num, title, useLoad } from './api';
import { Ask, AskDialog, LoadState, Status, Table } from './ui';
import { PageProps } from './AdminApp';

const CATEGORIES = ['outfit', 'helmet', 'backpack', 'weapon_skin', 'vehicle', 'battle_pass', 'emote'].map((c) => [c, title(c)] as const);
const RARITIES = ['common', 'rare', 'epic', 'legendary'].map((c) => [c, title(c)] as const);
type Item = StoreItemDef & { owners: number };

export function Store({ isAdmin }: PageProps) {
  const { data, error, loading, reload } = useLoad<{ items: Item[] }>('store.php');
  const [ask, setAsk] = useState<Ask | null>(null);
  const edit = (i?: Item): Ask => ({
    title: i ? `Edit ${i.name}` : 'New item', submit: 'Save item',
    text: i ? undefined : 'The item appears in the store straight away. How it looks in the game still needs a matching entry in the code.',
    fields: [
      { name: 'id', label: 'Item ID', value: i?.id, readOnly: !!i, required: true, help: i ? undefined : 'Lowercase letters, digits and dashes. Cannot be changed later.' },
      { name: 'name', label: 'Name', value: i?.name, required: true }, { name: 'description', label: 'Description', value: i?.description },
      { name: 'category', label: 'Category', type: 'select', value: i?.category ?? 'weapon_skin', options: CATEGORIES }, { name: 'rarity', label: 'Rarity', type: 'select', value: i?.rarity ?? 'rare', options: RARITIES },
      { name: 'price_bp', label: 'Price in BP', type: 'number', value: i?.price_bp ?? 500, help: '0 means it cannot be bought with BP.' }, { name: 'price_uc', label: 'Price in UC', type: 'number', value: i?.price_uc ?? 0, help: '0 means it cannot be bought with UC.' },
      { name: 'discount_pct', label: 'Discount, %', type: 'number', value: i?.discount_pct ?? 0 }, { name: 'color_hex', label: 'Main colour', type: 'color', value: i?.color_hex ?? '#46523c' }, { name: 'accent_hex', label: 'Accent colour', type: 'color', value: i?.accent_hex ?? '#f97316' },
      { name: 'active', label: 'On sale', type: 'checkbox', value: i ? !!i.active : true, help: 'Players who already own it keep it either way.' }
    ],
    run: async (v) => { await api('store.php', { ...v, price_bp: Number(v.price_bp), price_uc: Number(v.price_uc), discount_pct: Number(v.discount_pct) }); return 'Item saved.'; }
  });
  return (
    <>
      {isAdmin && <div className="mgr-filters"><button type="button" className="primary" onClick={() => setAsk(edit())}>New item</button></div>}
      <LoadState error={error} loading={loading} empty={!data} />
      {data && <Table empty="The store is empty." head={['Item', 'Category', 'Rarity', 'BP', 'UC', 'Discount', 'Owners', 'Status']} rows={data.items.map((i) => ({ key: i.id, onOpen: isAdmin ? () => setAsk(edit(i)) : undefined, cells: [
        <span className="mgr-item"><i style={{ background: `linear-gradient(135deg, ${i.color_hex} 50%, ${i.accent_hex} 50%)` }} />{isAdmin ? <button type="button" className="link"><b>{i.name}</b><small>{i.id}</small></button> : <b>{i.name}</b>}</span>,
        title(i.category), title(i.rarity), i.price_bp ? num(i.price_bp) : '–', i.price_uc ? num(i.price_uc) : '–', i.discount_pct ? `${i.discount_pct}%` : '–', num(i.owners), <Status tone={i.active ? 'good' : 'idle'}>{i.active ? 'On sale' : 'Hidden'}</Status>
      ] }))} />}
      {ask && <AskDialog ask={ask} onDone={(c) => { setAsk(null); if (c) reload(); }} />}
    </>
  );
}
