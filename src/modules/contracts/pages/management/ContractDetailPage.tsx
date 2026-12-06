import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, Loader2 } from 'lucide-react';
import { fetchContractById } from '../../../../services/api';
import { ErrorState } from '../../../../components/ui/EmptyState';
import { ContractDetailsContent } from '../../components/ContractDetailsContent';

export default function ContractDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [contract, setContract] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchContractById(id).then(data => { if (!cancelled) setContract(data); }).catch(err => { if (!cancelled) setError(err.message || 'Unable to load contract.'); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);
  return (
    <div className="space-y-3.5">
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0"
            onClick={() => navigate('/contracts/list')}
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[var(--ui-text)] truncate">Contract Details</h1>
            <p className="text-xs text-[var(--ui-muted)] truncate">
              {contract?.employeeName || 'Saved contract information'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-1 text-xs font-semibold text-[var(--ui-muted)]">
          <Eye size={13} /> Read only
        </span>
      </div>

      {loading ? (
        <div className="glass-card p-8 flex items-center justify-center gap-2 text-xs text-[var(--ui-muted)]" role="status">
          <Loader2 className="animate-spin text-[var(--ui-accent)]" size={16} />
          Loading contract...
        </div>
      ) : error || !contract ? (
        <ErrorState
          title="Contract not found"
          description={error || 'This contract does not exist.'}
          onRetry={() => window.location.reload()}
        />
      ) : (
        <ContractDetailsContent contract={contract} />
      )}
    </div>
  );
}
