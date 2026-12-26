/* Build a deliberately minimal FHIR R4 patient-summary document.
 * This is a prototype, not a claim of IPS profile conformance. */
(function (root) {
  "use strict";
  var definitions = [
    ["problems","Problems","11450-4","Condition",["clinicalStatus","verificationStatus","category","severity","code","onsetDateTime","onsetAge","onsetPeriod","onsetRange","abatementDateTime","abatementAge","abatementPeriod","abatementRange","recordedDate"]],
    ["allergies","Allergies and intolerances","48765-2","AllergyIntolerance",["clinicalStatus","verificationStatus","type","category","criticality","code","onsetDateTime","onsetAge","onsetPeriod","onsetRange","recordedDate","lastOccurrence","reaction"]],
    ["medications","Medications","10160-0","MedicationRequest",["status","statusReason","intent","category","priority","medicationCodeableConcept","authoredOn","dosageInstruction"]],
    ["immunizations","Immunizations","11369-6","Immunization",["status","statusReason","vaccineCode","occurrenceDateTime","occurrenceString","recorded","primarySource","statusReason","doseQuantity","route","site"]],
    ["results","Results","30954-2","Observation",["status","category","code","effectiveDateTime","effectivePeriod","effectiveInstant","issued","valueQuantity","valueCodeableConcept","valueString","valueBoolean","valueInteger","valueRange","valueRatio","valueSampledData","valueTime","valueDateTime","valuePeriod","dataAbsentReason","interpretation","referenceRange","component","bodySite","method"]]
  ];
  // Avoid copying embedded narratives, extensions, source IDs or references that
  // might disclose withheld categories or identify the source system.
  var blocked = new Set(["extension","modifierExtension","id","identifier","reference","contained","referenceRangeText","displayReference","assigner","note","authorReference","valueReference"]);
  function clean(v) {
    if (Array.isArray(v)) return v.map(clean);
    if (!v || typeof v !== "object") return v;
    var out = {};
    Object.keys(v).forEach(function(k) {
      if (!blocked.has(k) && k[0] !== "_" && v[k] !== undefined && v[k] !== null) out[k] = clean(v[k]);
    });
    return out;
  }
  function pick(src, fields) {
    var result = {};
    fields.forEach(function(k) { if (src[k] !== undefined && src[k] !== null) result[k] = clean(src[k]); });
    return result;
  }
  function makeEntry(type, data) {
    var id = crypto.randomUUID();
    return {fullUrl:"urn:uuid:"+id, resource:Object.assign({resourceType:type,id:id},data)};
  }
  function concept(code, label) { return {coding:[{system:"http://loinc.org",code:code,display:label}]}; }
  function xml(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  function narrative(s) { return {status:"generated",div:'<div xmlns="http://www.w3.org/1999/xhtml"><p>'+xml(s)+'</p></div>'}; }
  function resolveMedication(req, included) {
    var ref = req.medicationReference && req.medicationReference.reference;
    if (!ref) return null;
    if (ref[0] === "#") return (req.contained || []).find(function(m){return m.resourceType==="Medication" && m.id===ref.slice(1);});
    var match = ref.match(/(?:^|\/)(Medication\/[^/]+)(?:\/_history\/[^/]+)?$/);
    return included[ref] || (match && included[match[1]]) || null;
  }
  function build(data) {
    if (!data || !data.patient || data.patient.resourceType !== "Patient") throw new Error("A Patient resource is required.");
    var original = data.patient;
    var patient = makeEntry("Patient",pick(original,["name","gender","birthDate"]));
    // Name fields can contain periods or other metadata. Keep only display identity.
    if (patient.resource.name) patient.resource.name = original.name.map(function(n){return pick(n,["use","text","family","given","prefix","suffix"]);});
    var device = makeEntry("Device",{status:"active",deviceName:[{name:"My Visit Prep (synthetic demo)",type:"manufacturer-name"}]});
    var entries=[patient,device], sections=[], meds=new Map();
    definitions.forEach(function(def){
      var result = data[def[0]] || {items:[],error:"Unavailable"};
      var items = result.withheld || result.error ? [] : (result.items || []);
      var sectionEntries=[], seen=new Set();
      items.forEach(function(src){
        if (!src || src.resourceType!==def[3]) throw new Error("Unexpected resource in "+def[1]);
        if (src.id && seen.has(src.id)) return;
        if (src.id) seen.add(src.id);
        var ref = (src.subject || src.patient || {}).reference;
        if (ref && original.id && ref !== "Patient/"+original.id && !ref.endsWith("/Patient/"+original.id) && !ref.includes("/Patient/"+original.id+"/_history/")) throw new Error("Source patient reference does not match the selected patient.");
        var resource = pick(src,def[4]);
        resource[def[3]==="AllergyIntolerance" || def[3]==="Immunization" ? "patient":"subject"]={reference:patient.fullUrl};
        if (def[3]==="MedicationRequest" && !resource.medicationCodeableConcept) {
          var linked=resolveMedication(src,result.included || {});
          if (linked && linked.resourceType==="Medication" && linked.code) {
            var key=linked.id || JSON.stringify(linked.code);
            if (!meds.has(key)) {
              var med=makeEntry("Medication",pick(linked,["code","status","form","amount"]));
              meds.set(key,med); entries.push(med);
            }
            resource.medicationReference={reference:meds.get(key).fullUrl};
          } else {
            resource.medicationCodeableConcept={text:(src.medicationReference && src.medicationReference.display) || "Medication name unavailable in source record"};
          }
        }
        if (def[3]==="Condition" && !resource.code) resource.code={text:"Condition name not recorded"};
        var e=makeEntry(def[3],resource); entries.push(e);sectionEntries.push(e);
      });
      var section={title:def[1],code:concept(def[2],def[1])};
      var message;
      if (sectionEntries.length) {
        section.entry=sectionEntries.map(function(e){return {reference:e.fullUrl};});
        message=sectionEntries.length+" record(s) included."+(result.truncated?" Only the first page was retrieved; this section is incomplete.":"");
      } else {
        var reason=result.withheld?"withheld":"unavailable";
        message=result.withheld?"Left out by the patient when sharing.":result.error?"Could not be retrieved from the source record.":"No entries found in the retrieved source record; absence is not confirmed.";
        section.emptyReason={coding:[{system:"http://terminology.hl7.org/CodeSystem/list-empty-reason",code:reason}],text:message};
      }
      section.text=narrative(message); sections.push(section);
    });
    var timestamp=new Date().toISOString();
    var composition=makeEntry("Composition",{status:"final",type:concept("60591-5","Patient summary Document"),subject:{reference:patient.fullUrl},date:timestamp,title:"International Patient Summary (demonstration)",author:[{reference:device.fullUrl,display:"My Visit Prep"}],section:sections});
    var bundle={resourceType:"Bundle",type:"document",identifier:{system:"urn:ietf:rfc:3986",value:"urn:uuid:"+crypto.randomUUID()},timestamp:timestamp,entry:[composition].concat(entries)};
    validate(bundle); return bundle;
  }
  // Local structural checks; not a substitute for an official FHIR/IPS validator.
  function validate(bundle) {
    if (bundle.type!=="document" || !bundle.identifier || !bundle.identifier.system || !bundle.identifier.value || !bundle.timestamp || !bundle.entry.length || bundle.entry[0].resource.resourceType!=="Composition") throw new Error("Incomplete FHIR document.");
    var refs=new Set();
    var required = {
      Composition:["status","type","date","author","title","subject"],
      Observation:["status","code","subject"],
      MedicationRequest:["status","intent","subject"],
      Immunization:["status","vaccineCode","patient"],
      AllergyIntolerance:["patient"],
      Condition:["subject"]
    };
    bundle.entry.forEach(function(e){
      if (!/^urn:uuid:[0-9a-f-]{36}$/i.test(e.fullUrl) || refs.has(e.fullUrl)) throw new Error("Invalid or duplicate document reference.");
      refs.add(e.fullUrl);
      var r=e.resource;
      (required[r.resourceType] || []).forEach(function(k){
        if (r[k]===undefined || r[k]===null || (Array.isArray(r[k]) && !r[k].length)) throw new Error(r.resourceType + " is missing " + k + " in the source data.");
      });
      if (r.resourceType==="MedicationRequest" && !r.medicationReference && !r.medicationCodeableConcept) throw new Error("MedicationRequest lacks medication.");
      if (r.resourceType==="Immunization" && !r.occurrenceDateTime && !r.occurrenceString) throw new Error("Immunization lacks an occurrence date or description.");
    });
    function walk(obj){
      if (!obj || typeof obj!=="object") return;
      if (typeof obj.reference==="string" && !refs.has(obj.reference)) throw new Error("Unresolved document reference.");
      Object.values(obj).forEach(walk);
    }
    bundle.entry.forEach(function(e){walk(e.resource);});
    return true;
  }
  root.VisitDocument={build:build,validate:validate};
  if(typeof module!=="undefined") module.exports=root.VisitDocument;
})(typeof window!=="undefined"?window:globalThis);
