"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { vendorCatalog } from "@rish/core/catalog";
import type { SpecValues } from "@rish/db/catalog-schema";
import { catalogCopy } from "@rish/core/catalog/copy";
import { Feedback, Field, SpecEditor, SpecList, useCatalogMutation } from "@rish/core/catalog/ui";
import { formatDate, formatNumber, formatTaka, type Locale } from "@rish/core/i18n";

type Data = Awaited<ReturnType<typeof vendorCatalog>>;
type Listing = Data["own"][number];
export function Listings({ data, locale }: { data: Data; locale: Locale }) {
  const c = catalogCopy[locale];
  const [editing, setEditing] = useState<string | null>(null);
  const listing = data.own.find(row => row.offer.id === editing);
  return <>
    <div className="catalog-row">
      <h2>{c.offers}</h2>
      {data.categories.length > 0 && editing === null && <button type="button" className="auth-button auth-button-primary" onClick={() => setEditing("new")}>{c.newOffer}</button>}
    </div>
    {editing !== null && <section className="catalog-section">
      <h2>{listing ? c.editOffer : c.newOffer}</h2>
      <OfferForm key={editing} data={data} listing={listing} locale={locale} close={() => setEditing(null)} />
    </section>}
    {!data.categories.length && <p>{c.noCategories}</p>}
    {data.own.length ? <ul className="catalog-list">{data.own.map(row => <li key={row.offer.id}>
      <div className="catalog-row"><h3>{row.product.name} · {row.variant.name}</h3>
        <strong className="catalog-status" data-status={row.offer.status}>{c[row.offer.status]}</strong></div>
      <div className="catalog-row"><span className="vendor-muted">{row.offer.sku} · {row.category.name[locale]}</span>
        <span><b className="catalog-price">{formatTaka(row.offer.pricePoisha, locale)}</b> · {c.stock} {formatNumber(row.quantity, locale)}</span></div>
      {row.offer.reason && <p>{row.offer.reason}</p>}
      <PhotoPanel key={row.offer.id} data={data} listing={row} locale={locale} />
      <details><summary>{c.specs}</summary><SpecList fields={row.category.template.fields} locale={locale} values={row.offer.vendorSpecs} /></details>
      <details><summary>{c.history}</summary><ul className="vendor-history">{data.history.filter(event => event.offerId === row.offer.id).map((event, index) => <li key={index}>
        <strong>{c[event.status]}</strong><time>{formatDate(event.occurredAt, locale, { dateStyle: "medium", timeStyle: "short" })}</time>{event.reason && <p>{event.reason}</p>}
      </li>)}</ul></details>
      {editing === null && <div className="catalog-actions"><button className="auth-button auth-button-quiet" type="button" onClick={() => setEditing(row.offer.id)}>{c.editOffer}</button></div>}
    </li>)}</ul> : <p className="vendor-muted">{c.empty}</p>}
  </>;
}

function OfferForm({ data, listing, locale, close }: { data: Data; listing?: Listing; locale: Locale; close: () => void }) {
  const c = catalogCopy[locale];
  const [mode, setMode] = useState<"create" | "attach" | "variant">("create");
  const [categoryId, setCategoryId] = useState(listing?.category.id ?? "");
  const [brandId, setBrandId] = useState("");
  const [productName, setProductName] = useState("");
  const [variantName, setVariantName] = useState("");
  const [selected, setSelected] = useState("");
  const [sku, setSku] = useState(listing?.offer.sku ?? "");
  const [price, setPrice] = useState(listing ? String(listing.offer.pricePoisha / 100) : "");
  const [quantity, setQuantity] = useState(String(listing?.quantity ?? 0));
  const [specs, setSpecs] = useState<SpecValues>(listing?.offer.vendorSpecs ?? {});
  const mutation = useCatalogMutation("/vendor/api/shops/" + data.shop.id + "/offers");
  const selection = data.catalog.find(row => mode === "variant" ? row.product.id === selected : row.variant.id === selected);
  const category = listing?.category ?? (mode === "create" ? data.categories.find(row => row.id === categoryId) : selection?.category);
  const uniqueProducts = [...new Map(data.catalog.map(row => [row.product.id, row])).values()];
  const rows = mode === "variant" ? uniqueProducts : data.catalog;
  return <form className="catalog-form" onSubmit={event => {
    event.preventDefault();
    const values = { sku, pricePoisha: Math.round(Number(price) * 100), quantity: Number(quantity),
      vendorSpecs: specs };
    const input = listing ? { action: "edit", offerId: listing.offer.id, revision: listing.offer.revision, ...values } :
      mode === "create" ? { action: mode, categoryId, brandId: brandId || null, productName, variantName, ...values } :
      mode === "attach" ? { action: mode, variantId: selected, ...values } : { action: mode, productId: selected, variantName, ...values };
    void mutation.submit(input, close);
  }}>
    {!listing ? <>
      <Field label={c.listingType}><select value={mode} onChange={event => { setMode(event.target.value as typeof mode); setSelected(""); setSpecs({}); }}>
        <option value="create">{c.create}</option><option value="attach" disabled={!rows.length}>{c.attach}</option><option value="variant" disabled={!rows.length}>{c.newVariant}</option>
      </select></Field>
      {mode === "create" ? <div className="vendor-grid">
        <Field label={c.category}><select required value={categoryId} onChange={event => { setCategoryId(event.target.value); setSpecs({}); }}>
          <option value="">{c.select}</option>{data.categories.map(row => <option key={row.id} value={row.id}>{row.name[locale]}</option>)}
        </select></Field>
        <Field label={c.brand}><select value={brandId} onChange={event => setBrandId(event.target.value)}>
          <option value="">{c.noBrand}</option>{data.brands.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>
        <Field label={c.product}><input required maxLength={160} value={productName} onChange={event => setProductName(event.target.value)} /></Field>
        <Field label={c.variant}><input required maxLength={160} value={variantName} onChange={event => setVariantName(event.target.value)} /></Field>
      </div> : <>
        <Field label={mode === "variant" ? c.existingProduct : c.existing}><select required value={selected} onChange={event => { setSelected(event.target.value); setSpecs({}); }}>
          <option value="">{c.select}</option>{rows.map(row => <option key={mode === "variant" ? row.product.id : row.variant.id} value={mode === "variant" ? row.product.id : row.variant.id}>
            {row.product.name}{mode === "attach" ? " · " + row.variant.name : ""}
          </option>)}
        </select></Field>
        {mode === "variant" && <Field label={c.variant}><input required maxLength={160} value={variantName} onChange={event => setVariantName(event.target.value)} /></Field>}
      </>}
    </> : <p>{listing.product.name} · {listing.variant.name}</p>}
    <div className="vendor-grid">
      <Field label={c.sku}><input required maxLength={160} value={sku} onChange={event => setSku(event.target.value)} /></Field>
      <Field label={c.price}><input type="number" step=".01" min=".01" max="21474836.47" required value={price} onChange={event => setPrice(event.target.value)} /></Field>
      <Field label={c.stock}><input type="number" step="1" min="0" max="2147483647" required value={quantity} onChange={event => setQuantity(event.target.value)} /></Field>
    </div>
    {category && <section className="catalog-section"><h3>{c.specs}</h3><SpecEditor fields={category.template.fields} locale={locale} values={specs} onChange={setSpecs} /></section>}
    <div className="catalog-actions">
      <button className="auth-button auth-button-primary" disabled={mutation.pending || !category}>{listing ? c.save : c.submit}</button>
      <button type="button" className="auth-button auth-button-quiet" onClick={close} disabled={mutation.pending}>{c.cancel}</button>
    </div>
    <Feedback locale={locale} {...mutation} />
  </form>;
}

function PhotoPanel({ data, listing, locale }: { data: Data; listing: Listing; locale: Locale }) {
  const c = catalogCopy[locale];
  const router = useRouter();
  const photos = data.photos.filter(photo => photo.offerId === listing.offer.id);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ code: string }>();
  const base = "/vendor/api/shops/" + data.shop.id;
  async function change(method: string, url: string, file?: File) {
    setPending(true);
    setFeedback(undefined);
    try {
      const response = await fetch(url, { method, body: file, headers: file ? { "Content-Type": file.type } : undefined });
      const result = await response.json();
      if (!response.ok) setFeedback({ code: result.error ?? "unavailable" });
      else { setFile(null); setFeedback({ code: "saved" }); router.refresh(); }
    } catch { setFeedback({ code: "unavailable" }); }
    finally { setPending(false); }
  }
  return <details><summary>{c.photos} ({formatNumber(photos.length, locale)})</summary>
    <ul className="catalog-photos">{photos.map(photo => <li key={photo.id}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private, authorized upload */}
      <img src={base + "/photos/" + photo.id} alt={photo.name} width={120} height={120} />
      <button className="auth-button auth-button-quiet" type="button" disabled={pending} onClick={() => void change("DELETE", base + "/offers/" + listing.offer.id + "/photos/" + photo.id)}>{c.remove} <span className="visually-hidden">{photo.name}</span></button>
    </li>)}</ul>
    {photos.length < 8 && <form className="catalog-inline-form" onSubmit={event => {
      event.preventDefault(); if (file) void change("POST", base + "/offers/" + listing.offer.id + "/photos?name=" + encodeURIComponent(file.name), file);
    }}>
      <Field label={c.photos} hint={c.photoHelp}><input key={photos.length} type="file" accept="image/png,image/jpeg" required onChange={event => setFile(event.target.files?.[0] ?? null)} /></Field>
      <div className="catalog-actions"><button className="auth-button auth-button-quiet" disabled={!file || pending}>{c.upload}</button></div>
    </form>}
    <Feedback locale={locale} feedback={feedback} pending={pending} />
  </details>;
}
