"use client";

import { useState } from "react";
import type { staffCatalog } from "@rish/core/catalog";
import type { ContextRule, LocalizedLabel, SpecField, SpecTemplate } from "@rish/db/catalog-schema";
import { catalogCopy } from "@rish/core/catalog/copy";
import { emptyTemplate } from "@rish/core/catalog/contracts";
import { Feedback, Field, SpecInput, useCatalogMutation } from "@rish/core/catalog/ui";
import type { Locale } from "@rish/core/i18n";

type Data = Awaited<ReturnType<typeof staffCatalog>>;
type Category = Data["categories"][number];
type Brand = Data["brands"][number];
const endpoint = "/backoffice/api/catalog";
const blankLabel = () => ({ en: "", bn: "" });
const normalize = (values: string[]) => values.map(line => line.trim()).filter(Boolean);
const newField = (): SpecField => ({ key: "", label: blankLabel(), group: blankLabel(), type: "text", unit: "",
  required: false, keySpec: false, help: blankLabel(), synonyms: [], options: [] });

export function Definitions({ data, locale, editable }: { data: Data; locale: Locale; editable: boolean }) {
  const c = catalogCopy[locale];
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [brandId, setBrandId] = useState<string | null>(null);
  return <>
    <section className="catalog-section">
      <div className="catalog-row"><h2>{c.categories}</h2>
        {editable && categoryId === null && <button className="auth-button auth-button-primary" type="button" onClick={() => setCategoryId("new")}>{c.newCategory}</button>}
      </div>
      {categoryId !== null && <CategoryForm key={categoryId} data={data} category={data.categories.find(row => row.id === categoryId)} locale={locale} close={() => setCategoryId(null)} />}
      {data.categories.length ? <ul className="catalog-list">{data.categories.map(category => <li key={category.id}>
        <div className="catalog-row"><h3>{category.name[locale]}</h3><span className="vendor-muted">{category.slug}</span></div>
        <p className="vendor-muted">{data.categories.find(row => row.id === category.parentId)?.name[locale] ?? c.noParent}</p>
        <details><summary>{c.fields} ({category.template.fields.length})</summary>
          <ul className="vendor-history">{category.template.fields.map(field => <li key={field.key}>
            <strong>{field.label[locale]} · {field.group[locale]}</strong>
            <span>{c[field.type]} {field.unit} {field.required && " · " + c.required} {field.keySpec && " · " + c.keySpec}</span>
            {field.synonyms.length > 0 && <p>{c.synonyms} · {field.synonyms.join(", ")}</p>}
          </li>)}</ul>
          {category.template.synonyms.length > 0 && <p>{c.synonyms} · {category.template.synonyms.join(", ")}</p>}
          <p>{c.rules} ({category.template.rules.length})</p>
          <ul className="vendor-history">{category.template.rules.map((rule, index) => <li key={index}>{rule.label[locale]} · {rule.field} · {rule.context} · {String(rule.value)}</li>)}</ul>
        </details>
        {editable && categoryId === null && <div className="catalog-actions"><button type="button" className="auth-button auth-button-quiet"
          onClick={() => setCategoryId(category.id)}>{c.edit}</button></div>}
      </li>)}</ul> : <p className="vendor-muted">{c.noCategories}</p>}
    </section>
    <section className="catalog-section">
      <div className="catalog-row"><h2>{c.brands}</h2>
        {editable && brandId === null && <button className="auth-button auth-button-primary" type="button" onClick={() => setBrandId("new")}>{c.newBrand}</button>}
      </div>
      {brandId !== null && <BrandForm key={brandId} brand={data.brands.find(row => row.id === brandId)} locale={locale} close={() => setBrandId(null)} />}
      {data.brands.length ? <ul className="catalog-list">{data.brands.map(brand => <li key={brand.id}>
        <div className="catalog-row"><h3>{brand.name}</h3><span className="vendor-muted">{brand.slug}</span>
          {editable && brandId === null && <button className="auth-button auth-button-quiet" type="button" onClick={() => setBrandId(brand.id)}>{c.edit}</button>}
        </div>
      </li>)}</ul> : <p className="vendor-muted">{c.noBrands}</p>}
    </section>
  </>;
}

function BrandForm({ brand, locale, close }: { brand?: Brand; locale: Locale; close: () => void }) {
  const c = catalogCopy[locale];
  const [name, setName] = useState(brand?.name ?? "");
  const [slug, setSlug] = useState(brand?.slug ?? "");
  const mutation = useCatalogMutation(endpoint);
  return <form className="catalog-form" onSubmit={event => { event.preventDefault(); void mutation.submit({ action: "brand", id: brand?.id, name, slug }, close); }}>
    <div className="vendor-grid"><Field label={c.name}><input required maxLength={160} value={name} onChange={event => setName(event.target.value)} /></Field>
      <Field label={c.slug}><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} value={slug} onChange={event => setSlug(event.target.value)} /></Field></div>
    <FormActions locale={locale} mutation={mutation} close={close} />
  </form>;
}

function LabelFields({ label, value, locale, change, optional = false }: {
  label: { en: string; bn: string }; value: LocalizedLabel; locale: Locale; change: (value: LocalizedLabel) => void; optional?: boolean;
}) {
  return <>{(["en", "bn"] as const).map(language => <Field key={language} label={label[language]}>
    <input lang={language} required={!optional} maxLength={optional ? 300 : 160} value={value[language]}
      onChange={event => change({ ...value, [language]: event.target.value })} dir="auto" spellCheck={language === locale} />
  </Field>)}</>;
}

function CategoryForm({ data, category, locale, close }: { data: Data; category?: Category; locale: Locale; close: () => void }) {
  const c = catalogCopy[locale];
  const [name, setName] = useState(category?.name ?? blankLabel());
  const [slug, setSlug] = useState(category?.slug ?? "");
  const [parentId, setParent] = useState(category?.parentId ?? "");
  const [template, setTemplate] = useState<SpecTemplate>(category?.template ?? emptyTemplate);
  const mutation = useCatalogMutation(endpoint);
  function fieldChange(index: number, field: SpecField) {
    setTemplate(current => ({ ...current, fields: current.fields.map((item, i) => i === index ? field : item) }));
  }
  function ruleChange(index: number, rule: ContextRule) {
    setTemplate(current => ({ ...current, rules: current.rules.map((item, i) => i === index ? rule : item) }));
  }
  return <form className="catalog-form" onSubmit={event => {
    event.preventDefault();
    void mutation.submit({ action: "category", id: category?.id, revision: category?.revision, name, slug, parentId: parentId || null, template: { ...template, synonyms: normalize(template.synonyms),
      fields: template.fields.map(field => ({ ...field, synonyms: normalize(field.synonyms), options: normalize(field.options) })) } }, close);
  }}>
    <div className="vendor-grid">
      <LabelFields label={{ en: c.nameEn, bn: c.nameBn }} value={name} locale={locale} change={setName} />
      <Field label={c.slug}><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} value={slug} onChange={event => setSlug(event.target.value)} /></Field>
      <Field label={c.parent}><select value={parentId} onChange={event => setParent(event.target.value)}>
        <option value="">{c.noParent}</option>{data.categories.filter(row => row.id !== category?.id).map(row => <option value={row.id} key={row.id}>{row.name[locale]}</option>)}
      </select></Field>
    </div>
    <Field label={c.synonyms} hint={c.lineHelp}><LineInput value={template.synonyms} change={synonyms => setTemplate({ ...template, synonyms })} /></Field>
    <section className="catalog-section">
      <div className="catalog-row"><h3>{c.fields}</h3><button type="button" className="auth-button auth-button-quiet" onClick={() => setTemplate({ ...template, fields: [...template.fields, newField()] })} disabled={template.fields.length >= 40}>{c.addField}</button></div>
      {template.fields.map((field, index) => <fieldset className="catalog-group" key={index}>
        <legend>{field.label[locale] || c.field}</legend>
        <div className="catalog-form">
          <div className="vendor-grid">
            <Field label={c.fieldKey}><input required pattern="[a-z][a-z0-9_]{0,39}" value={field.key} onChange={event => fieldChange(index, { ...field, key: event.target.value })} /></Field>
            <Field label={c.type}><select value={field.type} onChange={event => fieldChange(index, { ...field, type: event.target.value as SpecField["type"], unit: "", options: [] })}>
              {(["text", "number", "boolean", "choice"] as const).map(type => <option key={type} value={type}>{c[type]}</option>)}
            </select></Field>
            <LabelFields label={{ en: c.nameEn, bn: c.nameBn }} value={field.label} locale={locale} change={label => fieldChange(index, { ...field, label })} />
            <LabelFields label={{ en: c.groupEn, bn: c.groupBn }} value={field.group} locale={locale} change={group => fieldChange(index, { ...field, group })} />
            <LabelFields label={{ en: c.helpEn, bn: c.helpBn }} value={field.help} locale={locale} optional change={help => fieldChange(index, { ...field, help })} />
            {field.type === "number" && <Field label={c.unit}><input value={field.unit} maxLength={30} onChange={event => fieldChange(index, { ...field, unit: event.target.value })} /></Field>}
            {field.type === "choice" && <Field label={c.options} hint={c.lineHelp}><LineInput value={field.options} change={options => fieldChange(index, { ...field, options })} /></Field>}
            <Field label={c.synonyms} hint={c.lineHelp}><LineInput value={field.synonyms} change={synonyms => fieldChange(index, { ...field, synonyms })} /></Field>
          </div>
          <div className="catalog-actions">
            <label className="catalog-check"><input type="checkbox" checked={field.required} onChange={event => fieldChange(index, { ...field, required: event.target.checked })} />{c.required}</label>
            <label className="catalog-check"><input type="checkbox" checked={field.keySpec} onChange={event => fieldChange(index, { ...field, keySpec: event.target.checked })} />{c.keySpec}</label>
            <button type="button" className="auth-button auth-button-quiet" onClick={() => setTemplate({ ...template, fields: template.fields.filter((_, i) => i !== index), rules: template.rules.filter(rule => rule.field !== field.key) })}>{c.remove}</button>
          </div>
        </div>
      </fieldset>)}
    </section>
    <section className="catalog-section">
      <div className="catalog-row"><h3>{c.rules}</h3><button type="button" className="auth-button auth-button-quiet" disabled={!template.fields.some(field => field.key) || template.rules.length >= 30}
        onClick={() => setTemplate({ ...template, rules: [...template.rules, { field: "", context: "search", value: "", label: blankLabel() }] })}>{c.addRule}</button></div>
      {template.rules.map((rule, index) => {
        const field = template.fields.find(row => row.key && row.key === rule.field);
        return <fieldset className="catalog-group" key={index}><legend>{rule.label[locale] || c.rules}</legend><div className="catalog-form">
          <div className="vendor-grid">
            <Field label={c.field}><select required value={rule.field} onChange={event => ruleChange(index, { ...rule, field: event.target.value, value: "" })}>
              <option value="">{c.select}</option>{template.fields.filter(row => row.key).map((row, i) => <option value={row.key} key={i}>{row.label[locale] || row.key}</option>)}
            </select></Field>
            <Field label={c.context}><select value={rule.context} onChange={event => ruleChange(index, { ...rule, context: event.target.value as ContextRule["context"] })}>
              {(["search", "filter", "serviceArea", "power", "savedSize"] as const).map(context => <option key={context} value={context}>{c[context === "filter" ? "filterContext" : context]}</option>)}
            </select></Field>
            {field && <SpecInput field={{ ...field, label: { en: c.matchValue, bn: c.matchValue }, help: blankLabel() }} locale={locale} required value={rule.value}
              onChange={value => ruleChange(index, { ...rule, value: value ?? "" })} />}
            <LabelFields label={{ en: c.nameEn, bn: c.nameBn }} value={rule.label} locale={locale} change={label => ruleChange(index, { ...rule, label })} />
          </div>
          <div className="catalog-actions"><button className="auth-button auth-button-quiet" type="button" onClick={() => setTemplate({ ...template, rules: template.rules.filter((_, i) => i !== index) })}>{c.remove}</button></div>
        </div></fieldset>;
      })}
    </section>
    <FormActions locale={locale} mutation={mutation} close={close} />
  </form>;
}

// Preserve blank lines while editing and normalize only the value sent to the API.
function LineInput({ value, change, ...fieldProps }: {
  value: string[]; change: (value: string[]) => void; id?: string; "aria-describedby"?: string;
}) {
  return <textarea {...fieldProps} rows={3} value={value.join("\n")} onChange={event => change(event.target.value.split("\n"))} />;
}

function FormActions({ locale, mutation, close }: { locale: Locale; mutation: ReturnType<typeof useCatalogMutation>; close: () => void }) {
  const c = catalogCopy[locale];
  return <><div className="catalog-actions">
    <button className="auth-button auth-button-primary" disabled={mutation.pending}>{c.save}</button>
    <button type="button" className="auth-button auth-button-quiet" disabled={mutation.pending} onClick={close}>{c.cancel}</button>
  </div><Feedback locale={locale} {...mutation} /></>;
}
