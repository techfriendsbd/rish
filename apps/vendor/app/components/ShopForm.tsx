"use client";

import Image from "next/image";
import { useState } from "react";
import type { Locale } from "@rish/core/i18n";
import type { ownShop } from "@rish/core/vendor";
import { vendorCopy } from "@rish/core/vendor/copy";
import type { VendorErrorCode } from "@rish/core/vendor/contracts";

export function ShopForm({ locale, shop }: { locale: Locale; shop: NonNullable<Awaited<ReturnType<typeof ownShop>>> }) {
  const copy = vendorCopy[locale];
  const [profile, setProfile] = useState({ name: shop.name, description: shop.description, policies: shop.policies, pickupAddress: shop.pickupAddress });
  const [hasLogo, setHasLogo] = useState(Boolean(shop.hasLogo));
  const [logoVersion, setLogoVersion] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<VendorErrorCode | null>(null);
  const [saved, setSaved] = useState(false);
  const path = "/vendor/api/shops/" + shop.id;
  async function mutate(action: string, file?: File) {
    if (busy) return;
    setBusy(action); setSaved(false); setError(null);
    try {
      const response = action === "profile"
        ? await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) })
        : await fetch(path + "/logo" + (file ? "?name=" + encodeURIComponent(file.name) : ""), {
          method: file ? "PUT" : "DELETE", headers: file ? { "Content-Type": file.type } : {}, body: file
        });
      if (!response.ok) { setError((await response.json()).error); return; }
      if (action !== "profile") { setHasLogo(Boolean(file)); setLogoVersion(value => value + 1); }
      setSaved(true);
    } catch { setError("unavailable"); }
    finally { setBusy(""); }
  }

  return <form className="vendor-form" onSubmit={event => { event.preventDefault(); void mutate("profile"); }}>
    <section className="vendor-section">
      <h2>{copy.logo}</h2>
      {hasLogo && <Image unoptimized width={128} height={128} className="vendor-logo" src={path + "/logo?v=" + logoVersion} alt={copy.logo} />}
      <p className="vendor-muted">{copy.logoHint}</p>
      <div className="vendor-file-control">
        <input id="shop-logo" className="visually-hidden" aria-label={copy.logo} type="file" accept=".png,.jpg,.jpeg"
          disabled={Boolean(busy)} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void mutate("logo", file); }} />
        <label htmlFor="shop-logo">{busy === "logo" ? copy.uploading : hasLogo ? copy.replace : copy.upload}</label>
        {hasLogo && <button className="auth-button auth-button-quiet" type="button" disabled={Boolean(busy)} onClick={() => void mutate("remove")}>{copy.removeLogo}</button>}
      </div>
    </section>
    <section className="vendor-section">
      <div className="vendor-grid">
        {(["name", "description", "policies", "pickupAddress"] as const).map(field => {
          const props = {
            id: "shop-" + field, value: profile[field], disabled: Boolean(busy), required: field === "name" || field === "pickupAddress",
            maxLength: { name: 160, description: 1500, policies: 2000, pickupAddress: 500 }[field],
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setProfile(current => ({ ...current, [field]: event.target.value }))
          };
          return <div className="vendor-field vendor-wide" key={field}>
            <label htmlFor={props.id}>{copy[field]}</label>
            {field === "name" ? <input {...props} /> : <textarea {...props} rows={3} />}
          </div>;
        })}
      </div>
    </section>
    {error && <p className="auth-error" role="alert">{copy.errors[error]}</p>}
    {saved && <p role="status">{copy.saved}</p>}
    <div className="vendor-actions"><button className="auth-button auth-button-primary" disabled={Boolean(busy)}>
      {busy === "profile" ? copy.saving : copy.saveShop}</button></div>
  </form>;
}
