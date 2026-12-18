CREATE TABLE "rish_storefront"."shop_performance" (
	"shop_id" uuid PRIMARY KEY NOT NULL,
	"rating_hundredths" smallint,
	"on_time_dispatch_basis_points" integer,
	CONSTRAINT "shop_rating_range" CHECK ("rish_storefront"."shop_performance"."rating_hundredths" between 100 and 500),
	CONSTRAINT "shop_dispatch_range" CHECK ("rish_storefront"."shop_performance"."on_time_dispatch_basis_points" between 0 and 10000)
);
--> statement-breakpoint
ALTER TABLE "rish_storefront"."shop_performance" ADD CONSTRAINT "shop_performance_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE cascade ON UPDATE no action;