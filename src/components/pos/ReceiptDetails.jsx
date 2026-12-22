import { useEffect, useState } from "react";
import { contactLines, receiptDetails } from "../../../shared/receipt";
import { fetchBusinessSettingsAPI } from "../../services/api";
import { getCompanyInfo } from "../../utils/companyInfo";

export function useReceiptBusiness() {
  const [business, setBusiness] = useState(null);
  useEffect(() => {
    let active = true;
    fetchBusinessSettingsAPI().then(data => {
      if (active) setBusiness(data);
    });
    return () => { active = false; };
  }, []);
  return { business: business || getCompanyInfo(), loadingBusiness: !business };
}

export function ReceiptContacts({ business, bill }) {
  return contactLines(business, bill).map((line, index) => (
    <p key={index} className="whitespace-pre-line [overflow-wrap:anywhere]">{line}</p>
  ));
}

export function ReceiptDetails({ bill, compact = false }) {
  const { number, time, date, outlet, servedBy } = receiptDetails(bill);
  return (
    <div className="space-y-1 [overflow-wrap:anywhere]">
      <div className="flex justify-between gap-1">
        <strong>{compact ? "Bill#:" : "Bill No:"} {number}</strong>
        {time && <span className="whitespace-nowrap">{!compact && "Time: "}{time}</span>}
      </div>
      <div className="flex justify-between gap-1">
        <span className="whitespace-nowrap">Date: {date}</span>
        <span className="text-right">{!compact && "Outlet: "}{outlet}</span>
      </div>
      {servedBy && (
        <div className="flex justify-between gap-1">
          <span className="whitespace-nowrap">Served by:</span>
          <strong className="text-right">{servedBy}</strong>
        </div>
      )}
    </div>
  );
}
