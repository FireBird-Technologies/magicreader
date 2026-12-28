import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..config import settings
from ..db import get_db
from ..models import User

router = APIRouter(prefix="/api/billing", tags=["billing"])


def _stripe() -> None:
    if settings.testing:
        raise HTTPException(404, "Billing is turned off in testing mode")
    if not (settings.stripe_secret_key and settings.stripe_price_id):
        raise HTTPException(503, "Payments are not configured yet")
    stripe.api_key = settings.stripe_secret_key


@router.post("/checkout")
def checkout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _stripe()
    if user.is_pro:
        raise HTTPException(400, "You already have the package")
    if not user.stripe_customer_id:
        customer = stripe.Customer.create(email=user.email, name=user.name or None,
                                          metadata={"user_id": str(user.id)})
        user.stripe_customer_id = customer.id
        db.commit()

    mode = "subscription" if settings.stripe_mode == "subscription" else "payment"
    session = stripe.checkout.Session.create(
        mode=mode,
        customer=user.stripe_customer_id,
        client_reference_id=str(user.id),
        line_items=[{"price": settings.stripe_price_id, "quantity": 1}],
        success_url=f"{settings.app_url}/library?checkout=success",
        cancel_url=f"{settings.app_url}/library?checkout=cancelled",
        allow_promotion_codes=True,
    )
    return {"url": session.url}


@router.post("/portal")
def portal(user: User = Depends(get_current_user)):
    _stripe()
    if not user.stripe_customer_id:
        raise HTTPException(400, "No billing account yet")
    session = stripe.billing_portal.Session.create(
        customer=user.stripe_customer_id, return_url=f"{settings.app_url}/library"
    )
    return {"url": session.url}


@router.post("/webhook")
async def webhook(request: Request, db: Session = Depends(get_db)):
    if not settings.stripe_webhook_secret:
        raise HTTPException(503, "Webhook secret missing")
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(
            payload, request.headers.get("stripe-signature", ""), settings.stripe_webhook_secret
        )
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(400, "Bad signature")

    obj = event["data"]["object"]
    if event["type"] == "checkout.session.completed" and obj.get("payment_status") in ("paid", "no_payment_required"):
        user = db.get(User, int(obj["client_reference_id"])) if obj.get("client_reference_id") else None
        if user:
            user.is_pro = True
            db.commit()
    elif event["type"] == "customer.subscription.deleted":
        user = db.query(User).filter(User.stripe_customer_id == obj.get("customer")).one_or_none()
        if user:
            user.is_pro = False
            db.commit()
    return {"received": True}
