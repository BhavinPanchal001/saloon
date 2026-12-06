import React, { useEffect, useState, useMemo } from 'react';
import { 
  Tags, Plus, Edit2, Trash2, X
} from 'lucide-react';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ListStatsBar, ListFilterBar } from '../../../components/ui/ListLayout';
import {
  fetchServiceCategoriesFromAPI,
  createServiceCategoryAPI,
  updateServiceCategoryAPI,
  deleteServiceCategoryAPI,
} from '../../../services/api';
import DeleteConfirmationModal from '../../contracts/components/common/DeleteConfirmationModal';
import '../styles/services.css';

const ServiceCategoryMasterPage: React.FC = () => {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [itemToDelete, setItemToDelete] = useState<any>(null);
  
  // Form State
  const [form, setForm] = useState({ name: '', code: '', status: 'active' });

  const loadCategories = async () => {
    setLoading(true);
    try {
      const data = await fetchServiceCategoriesFromAPI();
      setCategories(data);
    } catch (error) {
      console.error('Failed to load categories:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const handleAdd = () => {
    setEditingItem(null);
    setForm({ name: '', code: '', status: 'active' });
    setIsModalOpen(true);
  };

  const handleEdit = (item: any) => {
    setEditingItem(item);
    setForm({ name: item.name, code: item.code, status: item.status });
    setIsModalOpen(true);
  };

  const handleDeleteClick = (item: any) => {
    setItemToDelete(item);
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (itemToDelete) {
      await deleteServiceCategoryAPI(itemToDelete.id);
      loadCategories();
    }
    setIsDeleteOpen(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingItem) {
      await updateServiceCategoryAPI(editingItem.id, form);
    } else {
      await createServiceCategoryAPI(form);
    }
    setIsModalOpen(false);
    loadCategories();
  };

  const filteredCategories = categories.filter((cat) => {
    const matchesSearch =
      cat.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cat.code.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || (cat.status || 'active') === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Calculate stats
  const stats = useMemo(() => {
    const total = categories.length;
    const active = categories.filter((c) => (c.status || 'active') === 'active').length;
    const inactive = categories.filter((c) => c.status === 'inactive').length;
    return { total, active, inactive };
  }, [categories]);

  return (
    <div className="space-y-3">
      <PageHeader
        title="Service Category Master"
        description="Manage global classification for all your salon services."
        action={
          <button
            onClick={handleAdd}
            className="btn-premium-primary"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        }
      />

      <ListStatsBar
        items={[
          { label: "Total Categories", value: stats.total },
          { label: "Active", value: stats.active, tone: "success" },
          { label: "Inactive", value: stats.inactive, tone: "warning" },
        ]}
      />

      <ListFilterBar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search by name or code..."
        statusOptions={[
          { value: "all", label: "All", count: stats.total },
          { value: "active", label: "Active", count: stats.active },
          { value: "inactive", label: "Inactive", count: stats.inactive },
        ]}
        statusValue={statusFilter}
        onStatusChange={setStatusFilter}
      />

      {/* Categories Table */}
      <div className="table-container">
        <div className="overflow-x-auto">
          <table className="premium-table">
            <thead>
              <tr>
                <th>Category Name</th>
                <th>Internal Code</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-xs text-[var(--ui-muted)]">
                    Loading categories...
                  </td>
                </tr>
              ) : filteredCategories.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-xs text-[var(--ui-muted)]">
                    No categories found.
                  </td>
                </tr>
              ) : (
                filteredCategories.map((cat) => (
                  <tr key={cat.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] flex items-center justify-center font-bold text-xs shrink-0">
                          {cat.name.substring(0, 2).toUpperCase()}
                        </div>
                        <span className="font-semibold text-[var(--ui-text)]">{cat.name}</span>
                      </div>
                    </td>
                    <td>
                      <span className="text-xs font-mono font-semibold bg-[var(--ui-surface-2)] border border-[var(--ui-border)] px-2.5 py-0.5 rounded-md">
                        {cat.code}
                      </span>
                    </td>
                    <td>
                      <span className={`status-badge ${(cat.status || 'active') === 'active' ? 'status-active' : 'status-danger'}`}>
                        {cat.status || 'active'}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleEdit(cat)}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Edit Category"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteClick(cat)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Delete Category"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Form Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h3 className="text-xl font-extrabold text-slate-900">
                {editingItem ? 'Edit Category' : 'New Service Category'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
                <X size={20} className="text-slate-500" />
              </button>
            </div>
            
            <form onSubmit={handleSave} className="p-8 space-y-6">
              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Category Name</label>
                <input 
                  required
                  type="text" 
                  className="w-full px-5 py-4 bg-slate-50 border-none rounded-2xl text-sm focus:ring-2 focus:ring-gold-500/20 transition-all outline-none font-bold"
                  placeholder="e.g. Hair Care"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Category Code</label>
                <input 
                  type="text" 
                  className="w-full px-5 py-4 bg-slate-50 border-none rounded-2xl text-sm focus:ring-2 focus:ring-gold-500/20 transition-all outline-none font-mono"
                  placeholder="e.g. HAIR"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Status</label>
                <div className="flex gap-4">
                  {['active', 'inactive'].map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setForm({ ...form, status })}
                      className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase tracking-widest transition-all ${
                        form.status === status 
                          ? 'bg-navy-900 text-white shadow-lg shadow-navy-900/20' 
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 flex gap-3">
                <button 
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-4 text-sm font-bold text-slate-500 hover:text-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="flex-[2] py-4 bg-gold-500 text-navy-900 text-sm font-black rounded-2xl hover:bg-gold-600 transition-all shadow-xl shadow-gold-500/20 active:scale-95"
                >
                  {editingItem ? 'Save Changes' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DeleteConfirmationModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        itemName={itemToDelete?.name}
      />
    </div>
  );
};

export default ServiceCategoryMasterPage;
