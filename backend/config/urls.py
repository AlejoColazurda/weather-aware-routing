from django.urls import path
from trips.views import analyze, search

urlpatterns = [
    path("api/v1/locations/search", search),
    path("api/v1/trips/analyze", analyze),
]
