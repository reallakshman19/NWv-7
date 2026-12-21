export const NSE_DASHBOARD_INDICES = Object.freeze([
  {id:'INDEX:NSE:NIFTY50', name:'NIFTY 50', group:'derivatives'},
  {id:'INDEX:NSE:BANKNIFTY', name:'NIFTY BANK', group:'derivatives'},
  {id:'INDEX:NSE:NIFTYMIDCAP150', name:'NIFTY MIDCAP 150', group:'broad'},
  {id:'INDEX:NSE:NIFTYSMALLCAP250', name:'NIFTY SMALLCAP 250', group:'broad', cashName:'NIFTY SMLCAP 250'},
  {id:'INDEX:NSE:NIFTYNEXT50', name:'NIFTY NEXT 50', group:'derivatives'},
  {id:'INDEX:NSE:INDIAVIX', name:'INDIA VIX', group:'broad', volatility:true},
].map(Object.freeze));
