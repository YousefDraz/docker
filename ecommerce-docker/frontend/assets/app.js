const API = "/api";
const money = value => new Intl.NumberFormat("en-EG", {style:"currency", currency:"EGP", maximumFractionDigits:0}).format(value);
const state = { products: [], category: "All", cart: JSON.parse(localStorage.getItem("nova-cart") || "[]") };
const $ = id => document.getElementById(id);
const grid = $("product-grid");

function saveCart(){ localStorage.setItem("nova-cart", JSON.stringify(state.cart)); renderCart(); }
function toast(message){ const el=$("toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2300); }
function cartQty(){ return state.cart.reduce((sum,item)=>sum+item.quantity,0); }
function cartTotal(){ return state.cart.reduce((sum,item)=>sum+item.price*item.quantity,0); }

async function loadProducts(){
  try{
    const response=await fetch(`${API}/products`);
    if(!response.ok) throw new Error("Could not load products");
    const data=await response.json(); state.products=data.products || [];
    renderFilters(); renderProducts();
  }catch(error){ grid.innerHTML='<div class="loading-state">We could not load the collection. Please refresh in a moment.</div>'; $("product-count").textContent="Connection issue"; }
}
function renderFilters(){
  const categories=["All",...new Set(state.products.map(p=>p.category))];
  $("filters").innerHTML=categories.map(c=>`<button class="filter ${state.category===c?"active":""}" data-category="${escapeHtml(c)}">${c==="All"?"All items":escapeHtml(c)}</button>`).join("");
  $("filters").querySelectorAll("button").forEach(btn=>btn.addEventListener("click",()=>{state.category=btn.dataset.category;renderFilters();renderProducts();}));
}
function renderProducts(){
  const list=state.products.filter(p=>state.category==="All"||p.category===state.category);
  $("product-count").textContent=`${list.length} PRODUCTS`;
  if(!list.length){grid.innerHTML='<div class="loading-state">No products in this category yet.</div>';return;}
  grid.innerHTML=list.map(p=>`<article class="product-card">
    <div class="product-photo"><img src="${escapeAttr(p.image_url)}" alt="${escapeAttr(p.name)}" loading="lazy"><span class="product-tag">${escapeHtml(p.category)}</span><button class="quick-add" data-add="${p.id}" aria-label="Add ${escapeAttr(p.name)} to bag">+</button></div>
    <div class="product-info"><div><h3>${escapeHtml(p.name)}</h3><p>${p.stock>0?`${p.stock} available`:"Out of stock"}</p></div><span class="product-price">${money(p.price)}</span></div>
  </article>`).join("");
  grid.querySelectorAll("[data-add]").forEach(btn=>btn.addEventListener("click",()=>addToCart(Number(btn.dataset.add))));
}
function addToCart(id){
  const product=state.products.find(p=>p.id===id); if(!product||product.stock<1){toast("This item is currently unavailable.");return;}
  const existing=state.cart.find(i=>i.product_id===id);
  if(existing){if(existing.quantity>=product.stock){toast("You have reached the available stock.");return;}existing.quantity++;}
  else state.cart.push({product_id:id,name:product.name,price:product.price,image_url:product.image_url,quantity:1,stock:product.stock});
  saveCart(); toast("Added to your bag.");
}
function changeQty(id,delta){
  const item=state.cart.find(i=>i.product_id===id);if(!item)return;
  item.quantity+=delta;if(item.quantity<1)state.cart=state.cart.filter(i=>i.product_id!==id);
  if(item.quantity>item.stock){item.quantity=item.stock;toast("Available stock limit reached.");}
  saveCart();
}
function renderCart(){
  $("cart-count").textContent=cartQty();$("drawer-count").textContent=`(${cartQty()})`;$("cart-subtotal").textContent=money(cartTotal());$("checkout-total").textContent=money(cartTotal());
  $("cart-items").innerHTML=state.cart.length?state.cart.map(i=>`<div class="cart-row"><img src="${escapeAttr(i.image_url)}" alt=""><div><h4>${escapeHtml(i.name)}</h4><small>${money(i.price)}</small><div class="qty-control"><button data-qty="${i.product_id}" data-delta="-1">−</button><span>${i.quantity}</span><button data-qty="${i.product_id}" data-delta="1">+</button></div></div><button class="remove-item" data-remove="${i.product_id}">Remove</button></div>`).join(""):'<div class="empty-cart">Your bag is waiting for something good.</div>';
  $("cart-items").querySelectorAll("[data-qty]").forEach(b=>b.addEventListener("click",()=>changeQty(Number(b.dataset.qty),Number(b.dataset.delta))));
  $("cart-items").querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>{state.cart=state.cart.filter(i=>i.product_id!==Number(b.dataset.remove));saveCart();}));
}
function openCart(){ $("overlay").classList.add("open");$("cart-drawer").classList.add("open"); }
function closeCart(){ $("overlay").classList.remove("open");$("cart-drawer").classList.remove("open"); }
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function escapeAttr(value){return escapeHtml(value);}

$("open-cart").addEventListener("click",openCart);$("close-cart").addEventListener("click",closeCart);$("overlay").addEventListener("click",closeCart);
$("checkout-button").addEventListener("click",()=>{
  if(!state.cart.length){toast("Your bag is empty.");return;}
  closeCart();$("checkout-modal").classList.add("open");
});
$("close-checkout").addEventListener("click",()=>$("checkout-modal").classList.remove("open"));
$("checkout-modal").addEventListener("click",e=>{if(e.target===$("checkout-modal"))$("checkout-modal").classList.remove("open");});
$("checkout-form").addEventListener("submit",async e=>{
  e.preventDefault();const form=new FormData(e.currentTarget);const submit=e.currentTarget.querySelector("button[type=submit]");
  submit.disabled=true;submit.textContent="Placing your order…";
  try{
    const response=await fetch(`${API}/orders`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
      customer:{name:form.get("name"),email:form.get("email"),address:form.get("address")},
      items:state.cart.map(i=>({product_id:i.product_id,quantity:i.quantity}))
    })});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not place order");
    state.cart=[];saveCart();$("checkout-content").innerHTML=`<div class="order-success"><div style="font-size:42px;margin:24px 0 10px">✓</div><h3>Order confirmed.</h3><p>Your order number is <strong>#${data.order_id}</strong>.</p><p>Total paid at checkout: <strong>${money(data.total)}</strong></p><p style="color:#85897f;font-size:12px">This demo records the order; it does not process real payments.</p><button class="primary-button" id="continue-shopping">Continue shopping ↗</button></div>`;
    $("continue-shopping").addEventListener("click",()=>{$("checkout-modal").classList.remove("open");location.reload();});
    await loadProducts();
  }catch(err){toast(err.message);}
  finally{submit.disabled=false;if(submit.isConnected)submit.innerHTML='Place order <span>↗</span>';}
});
$("newsletter-form").addEventListener("submit",e=>{e.preventDefault();$("newsletter-message").textContent="Thanks — newsletter signup is a front-end demo.";e.currentTarget.reset();});
renderCart();loadProducts();
