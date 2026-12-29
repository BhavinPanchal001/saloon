'use strict';
module.exports={
  async up(qi,S){
    const tables=(await qi.showAllTables()).map(t=>typeof t==='string'?t:t.tableName);
    if(!tables.includes('admins')) return;
    const columns=await qi.describeTable('admins');
    for(const [name,attribute] of Object.entries({
      login_challenge_hash:{type:S.STRING(64),allowNull:true},
      login_challenge_expires_at:{type:S.DATE,allowNull:true},
      login_challenge_attempts:{type:S.INTEGER,allowNull:false,defaultValue:0},
      totp_last_step:{type:S.INTEGER,allowNull:true},
    })) if(!columns[name]) await qi.addColumn('admins',name,attribute);
  },
  async down(){throw new Error('Keep authentication replay and challenge state when rolling back application code.');},
};
