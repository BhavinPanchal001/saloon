import { useConfirm } from "../../../../components/ui/ConfirmProvider";
import React, { useState, useEffect } from 'react';
import { 
  Plus, Search, Filter, MoreHorizontal, Eye, Edit2, Trash2, 
  FileText, GitBranch, Calendar, User, ChevronDown, ChevronRight
} from 'lucide-react';
import { useToastStore } from '../../../../stores/toastStore';
import { useNavigate } from 'react-router-dom';
import ContractModuleLayout from '../../components/ContractModuleLayout';
import GroupFormModal from '../../components/groups/GroupFormModal';
import ContractDocuments from '../../components/ContractDocuments';
import { Modal } from '../../../../components/ui/Modal';
import { ListStatsBar, ListFilterBar } from '../../../../components/ui/ListLayout';
import { Contract, ContractStatus, ContractGroup } from '../../types';
import { fetchContracts, fetchContractGroups, saveContractGroup, deleteContractGroup, fetchStaff } from '../../../../services/api';

const formatContractDate = (value?: string) => {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};

const ContractListPage: React.FC = () => {
  const confirmAction = useConfirm();
  const [searchTerm, setSearchTerm] = useState('');
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [groups, setGroups] = useState<ContractGroup[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [groupBy, setGroupBy] = useState<'employee' | 'group'>('employee');
  const [isLoading, setIsLoading] = useState(true);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [documentContract, setDocumentContract] = useState<Contract | null>(null);
  const [editingGroup, setEditingGroup] = useState<ContractGroup | undefined>(undefined);
  const navigate = useNavigate();
  const toast = useToastStore();

  useEffect(() => {
    const loadData = async () => {
      try {
        const [contractsData, groupsData, staffData] = await Promise.all([
          fetchContracts(),
          fetchContractGroups(),
          fetchStaff()
        ]);
        
        const loadedGroups = Array.isArray(groupsData) ? groupsData : [];
        const loadedContracts = Array.isArray(contractsData) ? contractsData : [];
        const loadedStaff = Array.isArray(staffData) ? staffData : [];

        setGroups(loadedGroups);
        setContracts(loadedContracts);
        setStaff(loadedStaff);
      } catch (error) {
        toast.error('Unable to load contract data. Please reload.');
        setGroups([]); setContracts([]); setStaff([]);
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, []);

  const handleSaveGroup = async (groupData: any) => {
    try {
      const savedGroup = await saveContractGroup(groupData);
      setGroups(prev => {
        const exists = prev.some(g => g.id === savedGroup.id);
        if (exists) {
          return prev.map(g => g.id === savedGroup.id ? savedGroup : g);
        }
        return [savedGroup, ...prev];
      });
      setShowGroupModal(false);
      setEditingGroup(undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save group.');
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!await confirmAction('Are you sure you want to delete this contract group?')) return;
    try {
      await deleteContractGroup(groupId);
      setGroups(prev => prev.filter(g => g.id !== groupId));
      setContracts(prev => prev.filter(c => c.groupId !== groupId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete group.');
    }
  };

  // Group contracts by Employee & Group
  const getContractsForGroup = (groupId: string) => {
    return contracts.filter(c => c.groupId === groupId);
  };

  const employeeIdentity = (group: ContractGroup) => {
    const employee = staff.find(s => String(s.id) === String(group.employeeId));
    return {
      name: group.employeeName || employee?.name || 'Unknown employee',
      code: group.employeeCode || employee?.employeeCode || employee?.biometricCode ||
        (group.employeeId ? `ID ${group.employeeId}` : '—'),
    };
  };
  const effectiveStatus = (contract: Contract) => contract.effectiveStatus || contract.status;

  const filteredGroups = groups.filter(g => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    const groupNameMatch = (g.name || '').toLowerCase().includes(term);
    const identity = employeeIdentity(g);
    const empNameMatch = identity.name.toLowerCase().includes(term);
    const empCodeMatch = String(identity.code).toLowerCase().includes(term);
    return groupNameMatch || empNameMatch || empCodeMatch;
  });

  return (
    <ContractModuleLayout>
      <div className="space-y-3">
        
        <ListStatsBar items={[
          { label: 'Contract Groups', value: isLoading ? '-' : groups.length, tone: 'accent' },
          { label: 'Total Contracts', value: isLoading ? '-' : contracts.length },
          { label: 'Active Contracts', value: isLoading ? '-' : contracts.filter(c => effectiveStatus(c) === ContractStatus.ACTIVE).length, tone: 'success' },
          { label: 'Terminated / Expired', value: isLoading ? '-' : contracts.filter(c => [ContractStatus.TERMINATED, ContractStatus.EXPIRED, 'ended'].includes(effectiveStatus(c))).length, tone: 'danger' },
        ]} />
        <ListFilterBar
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder="Search employee, code or group..."
          statusOptions={[{ value: 'employee', label: 'Employee-wise' }, { value: 'group', label: 'Group-wise' }]}
          statusValue={groupBy}
          onStatusChange={(value) => setGroupBy(value as 'employee' | 'group')}
          rightSlot={<>
            <button className="btn-premium-outline flex items-center gap-1.5"><Filter className="h-3.5 w-3.5" /> Filters</button>
            <button onClick={() => { setEditingGroup(undefined); setShowGroupModal(true); }} className="btn-premium-primary"><Plus className="h-4 w-4" /> Create Contract Group</button>
          </>}
        />
        {/* ── Employee-wise Contract Group List ── */}
        <div className="space-y-3">
          {isLoading ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
              Loading Contract Groups...
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
              No contract groups found. Click <strong>Create Contract Group</strong> to add one.
            </div>
          ) : (
            filteredGroups.map((group) => {
              const { name: empName, code: empCode } = employeeIdentity(group);
              const groupContracts = getContractsForGroup(group.id);
              const displayDateRange = group.startDate && group.endDate 
                ? `${formatContractDate(group.startDate)} - ${formatContractDate(group.endDate)}`
                : group.startDate ? `${formatContractDate(group.startDate)} - Ongoing` : 'Dates not set';

              return (
                <div key={group.id} className="table-container">
                  
                  {/* ── Employee Contract Group Header Banner ── */}
                  <div className="flex flex-col justify-between gap-3 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-4 py-3 md:flex-row md:items-center">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold text-sm shrink-0">
                        <User className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 leading-none">{empName}</h3>
                          <span className="text-slate-400 text-sm">•</span>
                          <span className="text-xs font-bold text-slate-600">{empCode}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 font-medium">
                          {group.name}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 self-end md:self-center">
                      <div className="flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        <span>{displayDateRange}</span>
                      </div>

                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        (group.status || 'Active').toLowerCase() === 'active' 
                          ? 'bg-emerald-100 text-emerald-700' 
                          : 'bg-slate-100 text-slate-600'
                      }`}>
                        {group.status || 'Active'}
                      </span>

                      <button 
                        onClick={() => { setEditingGroup(group); setShowGroupModal(true); }}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-white rounded-lg transition-colors cursor-pointer"
                        title="Group options"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* ── Card Body: Contracts Section ── */}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 tracking-tight">
                        Contracts ({groupContracts.length})
                      </h4>
                      <button
                        onClick={() => navigate(`/contracts/new?groupId=${group.id}&employeeId=${group.employeeId || ''}`)}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Contract
                      </button>
                    </div>

                    {/* Child Contracts list */}
                    <div className="space-y-2.5">
                      {groupContracts.length === 0 ? (
                        <div className="p-4 bg-slate-50 rounded-xl text-center text-xs text-slate-400 italic border border-slate-100">
                          No contracts added to this group yet. Click <strong>+ Add Contract</strong> above.
                        </div>
                      ) : (
                        groupContracts.map((contract) => (
                          <div 
                            key={contract.id} 
                            className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 transition-colors hover:bg-[var(--ui-surface-2)] sm:flex-row sm:items-center"
                          >
                            <div className="flex items-center gap-3">
                              <span className="px-2 py-1 bg-slate-100 font-bold text-xs text-slate-700 rounded-md tracking-wider">
                                {contract.code || 'JOB'}
                              </span>
                              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                (contract.effectiveStatus || contract.status) === ContractStatus.ACTIVE
                                  ? 'bg-emerald-100 text-emerald-700' 
                                  : contract.status === ContractStatus.TERMINATED 
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-700'
                              }`}>
                                {contract.effectiveStatus || contract.status}
                              </span>
                              <span className="text-xs text-slate-500 font-medium">
                                {formatContractDate(contract.startDate)} - {formatContractDate(contract.endDate) || 'Ongoing'} • Version {contract.currentVersion || 1}
                              </span>
                            </div>

                            {/* Action Icon Buttons */}
                            <div className="flex items-center gap-1.5 self-end sm:self-center">
                              <button 
                                onClick={() => navigate(`/contracts/view/${contract.id}`)}
                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" 
                                title="View Contract"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => navigate(`/contracts/new?id=${contract.id}`)}
                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" 
                                title="Edit Contract"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button 
                                className="p-1.5 text-amber-500 hover:bg-amber-50 rounded-lg transition-colors" 
                                title="View Documents"
                                onClick={() => setDocumentContract(contract)}
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              <button 
                                className="p-1.5 text-purple-500 hover:bg-purple-50 rounded-lg transition-colors" 
                                onClick={() => navigate(`/contracts/new?reviseFrom=${contract.id}`)}
                                disabled={contract.status !== ContractStatus.ACTIVE}
                                title="Create Revision"
                              >
                                <GitBranch className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => {
                                  toast.error('Contract history is preserved and cannot be deleted.');
                                }}
                                className="p-1.5 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" 
                                title="Delete Contract"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create / Edit Group Modal */}
      {documentContract && <Modal isOpen={true} onClose={() => setDocumentContract(null)} title={`Documents - ${documentContract.code}`} size="xl"><ContractDocuments key={documentContract.id} contract={documentContract} /></Modal>}
      <GroupFormModal
        isOpen={showGroupModal}
        onClose={() => { setShowGroupModal(false); setEditingGroup(undefined); }}
        initialData={editingGroup}
        staffList={staff}
        onSave={handleSaveGroup}
      />
    </ContractModuleLayout>
  );
};

export default ContractListPage;
