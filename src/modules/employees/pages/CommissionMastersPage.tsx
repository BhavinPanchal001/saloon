import React from 'react';
import { ArrowLeft, Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../../components/ui/PageHeader';

const CommissionMastersPage: React.FC = () => {
  const navigate = useNavigate();
  return <div>
    <PageHeader title="Service commissions" description="Configure commission on each service." />
    <div className="glass-card p-6 space-y-4">
      <h3 className="text-lg font-bold">Configure commissions in Services</h3>
      <p>Set a fixed MYR amount per unit or a percentage of the service value after discounts. Products do not earn service commission.</p>
      <p>At checkout, assign participating employees and enter their shares. The shares must total exactly 100%. For a RM 200 service at 10%, a 60/40 split pays RM 12 and RM 8, not RM 20 each.</p>
      <p>Payroll includes eligible commissions from paid services in the selected month. Review the calculation before approving salary. No temporary tier settings are applied.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-premium-outline flex items-center gap-2" onClick={() => navigate('/staff')}><ArrowLeft size={16}/> Employees</button>
        <button className="btn-premium flex items-center gap-2" onClick={() => navigate('/services')}><Settings size={16}/> Manage services</button>
      </div>
    </div>
  </div>;
};
export default CommissionMastersPage;
